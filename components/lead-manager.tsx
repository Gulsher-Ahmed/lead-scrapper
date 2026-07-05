'use client'

import { useCallback, useEffect, useState } from 'react'
import { PipelineBoard } from '@/components/pipeline-board'
import { LeadDetailPanel } from '@/components/lead-detail-panel'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  ArrowLeft,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  Search,
  Table,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type SavedLead = {
  id: number
  name: string
  category: string | null
  address: string | null
  website: string | null
  phone: string | null
  email: string | null
  allEmails: string[] | null
  socials: Record<string, string> | null
  scanStatus: string | null
  emailSource: string | null
  stage: string
  score: number
  scoreOverride: number | null
  tags: string[]
  notes: string | null
  listId: number
  dedupeKey: string
  createdAt: string
  updatedAt: string
}

export type SavedList = {
  id: number
  name: string
  description: string | null
  color: string
  leadCount: number
}

export type Activity = {
  id: number
  type: string
  message: string
  createdAt: string
}

type ViewMode = 'pipeline' | 'table'

export function LeadManager() {
  const [lists, setLists] = useState<SavedList[]>([])
  const [selectedListId, setSelectedListId] = useState<number | null>(null)
  const [leads, setLeads] = useState<SavedLead[]>([])
  const [selectedLead, setSelectedLead] = useState<SavedLead | null>(null)
  const [activities, setActivities] = useState<Activity[]>([])
  const [viewMode, setViewMode] = useState<ViewMode>('pipeline')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  // Fetch lists
  useEffect(() => {
    fetch('/api/lists')
      .then((r) => r.json())
      .then((data) => {
        setLists(data.lists ?? [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  // Fetch leads when list is selected
  useEffect(() => {
    if (selectedListId === null) return
    setLoading(true)
    const params = new URLSearchParams({ listId: String(selectedListId) })
    if (search) params.set('search', search)
    fetch(`/api/leads?${params}`)
      .then((r) => r.json())
      .then((data) => {
        setLeads(data.leads ?? [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [selectedListId, search])

  // Fetch activities when lead is selected
  useEffect(() => {
    if (!selectedLead) return
    fetch(`/api/leads/${selectedLead.id}`)
      .then((r) => r.json())
      .then((data) => {
        setActivities(data.activities ?? [])
      })
      .catch(() => {})
  }, [selectedLead?.id])

  const handleStageChange = useCallback(
    async (leadId: number, newStage: string) => {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: newStage }),
      })
      if (res.ok) {
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, stage: newStage } : l)),
        )
        if (selectedLead?.id === leadId) {
          setSelectedLead((prev) => (prev ? { ...prev, stage: newStage } : null))
        }
      }
    },
    [selectedLead],
  )

  const handleUpdateLead = useCallback(
    async (leadId: number, updates: Partial<SavedLead>) => {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      if (res.ok) {
        const data = await res.json()
        setLeads((prev) =>
          prev.map((l) => (l.id === leadId ? { ...l, ...data.lead } : l)),
        )
        if (selectedLead?.id === leadId) {
          setSelectedLead((prev) => (prev ? { ...prev, ...data.lead } : null))
        }
      }
    },
    [selectedLead],
  )

  const handleCreateList = useCallback(async (name: string) => {
    const res = await fetch('/api/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    if (res.ok) {
      const data = await res.json()
      setLists((prev) => [...prev, { ...data.list, leadCount: 0 }])
      setSelectedListId(data.list.id)
    }
  }, [])

  // List selection view
  if (selectedListId === null) {
    return (
      <div className="flex h-dvh flex-col">
        <header className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <a href="/" className="text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" />
            </a>
            <h1 className="text-lg font-semibold">Lead Management</h1>
          </div>
          <Button
            size="sm"
            onClick={() => {
              const name = prompt('List name:')
              if (name?.trim()) handleCreateList(name.trim())
            }}
            className="gap-1.5"
          >
            <Plus className="size-3.5" />
            New List
          </Button>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <p className="text-center text-sm text-muted-foreground">Loading...</p>
          ) : lists.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 py-20">
              <div className="flex size-16 items-center justify-center rounded-2xl bg-secondary">
                <FolderOpen className="size-8 text-muted-foreground" />
              </div>
              <div className="text-center">
                <h2 className="text-lg font-semibold">No lists yet</h2>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Save leads from the agent to create your first list, or create one
                  manually.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setSelectedListId(list.id)}
                  className="flex flex-col gap-2 rounded-xl border border-border p-5 text-left transition-colors hover:border-primary/40 hover:bg-secondary/40"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        'size-3 rounded-full',
                        list.color === 'emerald' && 'bg-emerald-500',
                        list.color === 'blue' && 'bg-blue-500',
                        list.color === 'purple' && 'bg-purple-500',
                        list.color === 'amber' && 'bg-amber-500',
                        list.color === 'red' && 'bg-red-500',
                        list.color === 'pink' && 'bg-pink-500',
                      )}
                    />
                    <span className="text-sm font-medium">{list.name}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {list.leadCount} lead{list.leadCount !== 1 ? 's' : ''}
                  </span>
                  {list.description && (
                    <span className="text-xs text-muted-foreground line-clamp-2">
                      {list.description}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </main>
      </div>
    )
  }

  const selectedListName = lists.find((l) => l.id === selectedListId)?.name ?? 'Leads'

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-border px-6 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSelectedListId(null)
              setSelectedLead(null)
            }}
            className="text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </button>
          <h1 className="text-sm font-semibold">{selectedListName}</h1>
          <Badge variant="secondary" className="text-xs">
            {leads.length} leads
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search leads..."
              className="h-8 w-48 pl-8 text-sm"
            />
          </div>
          <div className="flex rounded-lg border border-border p-0.5" role="group">
            <button
              type="button"
              onClick={() => setViewMode('pipeline')}
              className={cn(
                'rounded-md p-1.5 transition-colors',
                viewMode === 'pipeline' ? 'bg-secondary text-foreground' : 'text-muted-foreground',
              )}
              title="Pipeline view"
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn(
                'rounded-md p-1.5 transition-colors',
                viewMode === 'table' ? 'bg-secondary text-foreground' : 'text-muted-foreground',
              )}
              title="Table view"
            >
              <List className="size-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        <div className="flex-1 overflow-auto">
          {loading ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Loading...</p>
          ) : viewMode === 'pipeline' ? (
            <PipelineBoard
              leads={leads}
              onStageChange={handleStageChange}
              onSelectLead={setSelectedLead}
            />
          ) : (
            <LeadTable
              leads={leads}
              onSelectLead={setSelectedLead}
              onStageChange={handleStageChange}
            />
          )}
        </div>

        {selectedLead && (
          <LeadDetailPanel
            lead={selectedLead}
            activities={activities}
            onUpdate={(updates) => handleUpdateLead(selectedLead.id, updates)}
            onClose={() => setSelectedLead(null)}
            onStageChange={(stage) => handleStageChange(selectedLead.id, stage)}
          />
        )}
      </main>
    </div>
  )
}

// Simple table view
function LeadTable({
  leads,
  onSelectLead,
  onStageChange,
}: {
  leads: SavedLead[]
  onSelectLead: (lead: SavedLead) => void
  onStageChange: (id: number, stage: string) => void
}) {
  const stageColors: Record<string, string> = {
    new: 'text-blue-400',
    contacted: 'text-amber-400',
    qualified: 'text-purple-400',
    won: 'text-green-400',
    lost: 'text-red-400',
  }

  return (
    <div className="min-w-[800px]">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-4 py-3 font-medium">Name</th>
            <th className="px-4 py-3 font-medium">Email</th>
            <th className="px-4 py-3 font-medium">Stage</th>
            <th className="px-4 py-3 font-medium">Score</th>
            <th className="px-4 py-3 font-medium">Tags</th>
            <th className="px-4 py-3 font-medium">Category</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => (
            <tr
              key={lead.id}
              onClick={() => onSelectLead(lead)}
              className="cursor-pointer border-b border-border/50 transition-colors hover:bg-secondary/40"
            >
              <td className="px-4 py-3">
                <div className="flex flex-col">
                  <span className="font-medium">{lead.name}</span>
                  <span className="text-xs text-muted-foreground">{lead.address}</span>
                </div>
              </td>
              <td className="px-4 py-3">
                {lead.email ? (
                  <span className="text-primary">{lead.email}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className="px-4 py-3">
                <span className={cn('capitalize', stageColors[lead.stage] ?? '')}>
                  {lead.stage}
                </span>
              </td>
              <td className="px-4 py-3">
                <span className="font-mono text-xs">{lead.scoreOverride ?? lead.score}</span>
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  {lead.tags.slice(0, 3).map((tag) => (
                    <Badge key={tag} variant="secondary" className="text-[10px]">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </td>
              <td className="px-4 py-3">
                <span className="text-xs text-muted-foreground">{lead.category}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {leads.length === 0 && (
        <p className="p-8 text-center text-sm text-muted-foreground">
          No leads in this list yet.
        </p>
      )}
    </div>
  )
}
