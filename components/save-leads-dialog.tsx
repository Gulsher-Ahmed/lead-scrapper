'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  Database,
  FolderPlus,
  Loader2,
  X,
  Check,
  Mail,
  Users,
  AlertCircle,
  CheckCircle2,
  Plus,
} from 'lucide-react'
import type { Lead } from '@/lib/types'

type ListOption = {
  id: number
  name: string
  color: string
  leadCount?: number
}

type Props = {
  leads: Lead[]
  onClose: () => void
  onSaved: () => void
}

export function SaveLeadsDialog({ leads, onClose, onSaved }: Props) {
  const [lists, setLists] = useState<ListOption[]>([])
  const [selectedListId, setSelectedListId] = useState<number | null>(null)
  const [newListName, setNewListName] = useState('')
  const [creatingList, setCreatingList] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const stats = useMemo(() => {
    const withEmail = leads.filter((l) => l.email).length
    const withWebsite = leads.filter((l) => l.website).length
    const withPhone = leads.filter((l) => l.phone).length
    return { total: leads.length, withEmail, withWebsite, withPhone }
  }, [leads])

  useEffect(() => {
    fetch('/api/lists')
      .then((r) => r.json())
      .then((data) => {
        const loaded = data.lists ?? []
        setLists(loaded)
        if (loaded.length > 0) setSelectedListId(loaded[0].id)
      })
      .catch(() => {})
  }, [])

  async function handleCreateList() {
    if (!newListName.trim()) return
    setCreatingList(true)
    try {
      const res = await fetch('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newListName.trim() }),
      })
      if (res.ok) {
        const data = await res.json()
        const newList = { id: data.list.id, name: data.list.name, color: data.list.color }
        setLists((prev) => [...prev, newList])
        setSelectedListId(newList.id)
        setNewListName('')
      }
    } finally {
      setCreatingList(false)
    }
  }

  async function handleSave() {
    if (selectedListId === null) return
    setSaving(true)
    setError(null)
    try {
      const payload = leads.map((l) => ({
        name: l.name,
        category: l.category,
        address: l.address,
        website: l.website,
        phone: l.phone,
        email: l.email,
        emailSource: l.emailSource,
        allEmails: l.allEmails,
        socials: l.socials as Record<string, string> | undefined,
        scanStatus: l.scanStatus,
        lat: String(l.lat),
        lon: String(l.lon),
        osmId:
          l.id.startsWith('node-') || l.id.startsWith('way-') || l.id.startsWith('relation-')
            ? l.id
            : undefined,
      }))

      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listId: selectedListId, leads: payload }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? `Failed to save (${res.status})`)
        return
      }

      setSaved(true)
      setTimeout(() => onSaved(), 1200)
    } catch {
      setError('Network error — check that DATABASE_URL is configured in .env.local')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-xl border border-border bg-background p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <Database className="size-5 text-primary" />
            <h2 className="text-base font-semibold">Save Leads to List</h2>
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>

        {/* Stats */}
        <div className="rounded-lg border border-border bg-secondary/30 p-3 space-y-2 mb-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="size-3.5 text-blue-400" />
              <span className="text-xs text-muted-foreground">Total leads</span>
            </div>
            <span className="text-sm font-medium">{stats.total}</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mail className="size-3.5 text-green-400" />
              <span className="text-xs text-muted-foreground">With email</span>
            </div>
            <span className="text-sm font-medium">
              {stats.withEmail}
              <span className="text-xs text-muted-foreground ml-1">
                ({stats.total > 0 ? Math.round((stats.withEmail / stats.total) * 100) : 0}%)
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-3.5 text-emerald-400" />
              <span className="text-xs text-muted-foreground">With website</span>
            </div>
            <span className="text-sm font-medium">{stats.withWebsite}</span>
          </div>
        </div>

        <Separator className="mb-5" />

        {/* List selection */}
        <div className="mb-5">
          <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2.5 block">
            Select or create a list
          </label>

          {lists.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setSelectedListId(list.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                    selectedListId === list.id
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border text-muted-foreground hover:border-primary/40'
                  }`}
                >
                  {list.name}
                  {list.leadCount != null && (
                    <Badge variant="secondary" className="text-[10px] h-4 px-1">
                      {list.leadCount}
                    </Badge>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Input
              placeholder="New list name..."
              value={newListName}
              onChange={(e) => setNewListName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreateList() }}
              className="h-9 text-sm"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleCreateList}
              disabled={!newListName.trim() || creatingList}
              className="gap-1.5 shrink-0 h-9"
            >
              {creatingList ? <Loader2 className="size-3.5 animate-spin" /> : <FolderPlus className="size-3.5" />}
              Create
            </Button>
          </div>
        </div>

        {/* Dedupe info */}
        <div className="flex items-start gap-2 rounded-md bg-blue-500/5 border border-blue-500/20 px-3 py-2 mb-5">
          <AlertCircle className="size-3.5 text-blue-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-blue-300/80 leading-relaxed">
            Duplicate leads are detected automatically. If a lead already exists in this list, it will be updated with the latest data.
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="mb-4 rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={selectedListId === null || saving || saved}
            className="gap-1.5"
          >
            {saving ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Saving...
              </>
            ) : saved ? (
              <>
                <Check className="size-3.5" />
                Saved!
              </>
            ) : (
              <>
                <Database className="size-3.5" />
                Save {stats.total} leads
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
