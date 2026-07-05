'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import type { LeadAgentUIMessage } from '@/lib/agent'
import type { Lead, ScanStatus, Socials } from '@/lib/types'
import { ChatPanel } from '@/components/chat-panel'
import { LeadsTable } from '@/components/leads-table'
import { SaveLeadsDialog } from '@/components/save-leads-dialog'
import { Database, Radar } from 'lucide-react'
import { cn } from '@/lib/utils'

type ScanResult = {
  id: string
  status: string
  email?: string
  allEmails?: string[]
  source?: string
  socials?: Socials
  sitePhone?: string
}

export type ScanProgress = {
  running: boolean
  done: number
  total: number
}

export function LeadScout() {
  const [mobileView, setMobileView] = useState<'chat' | 'leads'>('chat')
  const [scanResults, setScanResults] = useState<Map<string, ScanResult>>(new Map())
  const [scanningIds, setScanningIds] = useState<Set<string>>(new Set())
  const [scanProgress, setScanProgress] = useState<ScanProgress>({
    running: false,
    done: 0,
    total: 0,
  })
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const scanAbortRef = useRef<AbortController | null>(null)

  const { messages, sendMessage, status, stop, error } = useChat<LeadAgentUIMessage>({
    transport: new DefaultChatTransport({ api: '/api/chat' }),
  })

  // Derive the leads list from tool outputs + bulk scan results.
  const leads = useMemo(() => {
    const map = new Map<string, Lead>()
    for (const message of messages) {
      for (const part of message.parts) {
        if (part.type === 'tool-searchBusinesses' && part.state === 'output-available') {
          const output = part.output as { leads?: Lead[] }
          for (const lead of output.leads ?? []) {
            map.set(lead.id, { ...map.get(lead.id), ...lead })
          }
        }
        if (part.type === 'tool-findEmails' && part.state === 'output-available') {
          const output = part.output as { results?: ScanResult[] }
          for (const result of output.results ?? []) {
            applyScan(map, result)
          }
        }
      }
    }
    for (const result of scanResults.values()) {
      applyScan(map, result)
    }
    for (const lead of map.values()) {
      if (scanningIds.has(lead.id) && !lead.email) {
        map.set(lead.id, { ...lead, scanStatus: 'scanning' })
      }
    }
    return [...map.values()]
  }, [messages, scanResults, scanningIds])

  const scanAll = useCallback(
    async (targets: Array<{ id: string; website: string }>) => {
      if (!targets.length || scanProgress.running) return
      const controller = new AbortController()
      scanAbortRef.current = controller
      setScanProgress({ running: true, done: 0, total: targets.length })
      setScanningIds(new Set(targets.map((t) => t.id)))
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targets }),
          signal: controller.signal,
        })
        if (!res.ok || !res.body) throw new Error(`Scan failed (${res.status})`)
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            if (!line.trim()) continue
            const result = JSON.parse(line) as ScanResult
            setScanResults((prev) => new Map(prev).set(result.id, result))
            setScanningIds((prev) => {
              const next = new Set(prev)
              next.delete(result.id)
              return next
            })
            setScanProgress((prev) => ({ ...prev, done: prev.done + 1 }))
          }
        }
      } catch {
        // Aborted or network error - keep whatever results already streamed in
      } finally {
        setScanningIds(new Set())
        setScanProgress((prev) => ({ ...prev, running: false }))
        scanAbortRef.current = null
      }
    },
    [scanProgress.running],
  )

  const stopScan = useCallback(() => {
    scanAbortRef.current?.abort()
  }, [])

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-border px-4 py-3 md:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary">
            <Radar className="size-4.5 text-primary-foreground" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <h1 className="text-sm font-semibold leading-tight">LeadScout</h1>
            <p className="text-[11px] leading-tight text-muted-foreground">
              Free open-data B2B lead agent
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-xs text-muted-foreground sm:block">
            {leads.length > 0 && `${leads.length} leads · ${leads.filter((l) => l.email).length} emails`}
          </span>
          {leads.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSaveDialog(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground sm:flex"
              title="Save leads to database"
            >
              <Database className="size-3.5" />
              Save
            </button>
          )}
          <a
            href="/leads"
            className="hidden items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground sm:flex"
          >
            Manage
          </a>
          {/* Mobile view switcher */}
          <div className="flex rounded-lg border border-border p-0.5 md:hidden" role="group" aria-label="Switch view">
            {(
              [
                ['chat', 'Chat'],
                ['leads', `Leads${leads.length ? ` (${leads.length})` : ''}`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMobileView(value)}
                aria-pressed={mobileView === value}
                className={cn(
                  'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                  mobileView === value
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        <section
          aria-label="Agent chat"
          className={cn(
            'w-full flex-col border-r border-border md:flex md:w-105 md:shrink-0 lg:w-120',
            mobileView === 'chat' ? 'flex' : 'hidden',
          )}
        >
          <ChatPanel
            messages={messages}
            status={status}
            error={error}
            onSend={(text) => {
              sendMessage({ text })
            }}
            onStop={stop}
          />
        </section>
        <section
          aria-label="Lead results"
          className={cn('min-w-0 flex-1 flex-col md:flex', mobileView === 'leads' ? 'flex' : 'hidden')}
        >
          <LeadsTable
            leads={leads}
            scanProgress={scanProgress}
            onScanAll={scanAll}
            onStopScan={stopScan}
          />
        </section>
      </main>

      {showSaveDialog && (
        <SaveLeadsDialog
          leads={leads}
          onClose={() => setShowSaveDialog(false)}
          onSaved={() => setShowSaveDialog(false)}
        />
      )}
    </div>
  )
}

function applyScan(map: Map<string, Lead>, result: ScanResult) {
  const existing = map.get(result.id)
  if (!existing) return
  const next: Lead = { ...existing, scanStatus: result.status as ScanStatus }
  if (result.status === 'found' && result.email) {
    next.email = result.email
    next.emailSource = result.source
    next.allEmails = result.allEmails
  }
  if (result.socials) next.socials = { ...result.socials, ...existing.socials }
  if (result.sitePhone && !existing.phone) next.phone = result.sitePhone
  map.set(result.id, next)
}
