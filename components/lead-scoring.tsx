"use client"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Check, X, AlertTriangle, Zap } from "lucide-react"

interface ScoringFactor {
  label: string
  points: number
  met: boolean
}

/** Accepts both the in-memory Lead type and the database SavedLead type. */
interface Scorable {
  email?: string | null
  website?: string | null
  phone?: string | null
  socials?: Record<string, string> | null
  rating?: number | null
  reviewCount?: number | null
  openNow?: boolean | null
  source?: string | null
}

interface LeadScoringProps {
  lead: Scorable
  scoreOverride?: number | null
}

function calculateFactors(lead: Scorable): ScoringFactor[] {
  return [
    {
      label: "Has email",
      points: 20,
      met: Boolean(lead.email),
    },
    {
      label: "Has website",
      points: 15,
      met: Boolean(lead.website),
    },
    {
      label: "Has phone number",
      points: 15,
      met: Boolean(lead.phone),
    },
    {
      label: "Has social profiles",
      points: 10,
      met: Boolean(
        lead.socials &&
          Object.values(lead.socials).some((v) => Boolean(v))
      ),
    },
    {
      label: "Rating 4+",
      points: 15,
      met: Boolean(lead.rating && lead.rating >= 4),
    },
    {
      label: "Has 10+ reviews",
      points: 10,
      met: Boolean(lead.reviewCount && lead.reviewCount >= 10),
    },
    {
      label: "Currently open",
      points: 5,
      met: Boolean(lead.openNow),
    },
    {
      label: "Multiple data sources",
      points: 10,
      met: lead.source === "merged",
    },
  ]
}

export function calculateScore(lead: Scorable): number {
  const factors = calculateFactors(lead)
  return factors.reduce((sum, f) => sum + (f.met ? f.points : 0), 0)
}

export function LeadScoring({ lead, scoreOverride }: LeadScoringProps) {
  const factors = calculateFactors(lead)
  const calculatedScore = factors.reduce(
    (sum, f) => sum + (f.met ? f.points : 0),
    0
  )
  const displayScore = scoreOverride ?? calculatedScore

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-green-400"
    if (score >= 60) return "text-blue-400"
    if (score >= 40) return "text-amber-400"
    return "text-red-400"
  }

  const getScoreBg = (score: number) => {
    if (score >= 80) return "bg-green-500"
    if (score >= 60) return "bg-blue-500"
    if (score >= 40) return "bg-amber-500"
    return "bg-red-500"
  }

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.01] p-4">
      {/* Score header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Lead Score
        </h3>
        <div className="flex items-center gap-2">
          <span className={`text-2xl font-bold ${getScoreColor(displayScore)}`}>
            {displayScore}
          </span>
          <span className="text-xs text-muted-foreground/50">/100</span>
        </div>
      </div>

      {/* Score bar */}
      <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden mb-4">
        <div
          className={`h-full rounded-full transition-all duration-500 ${getScoreBg(displayScore)}`}
          style={{ width: `${displayScore}%` }}
        />
      </div>

      {/* Override notice */}
      {scoreOverride !== undefined && scoreOverride !== null && (
        <div className="flex items-center gap-2 rounded-md bg-amber-500/10 border border-amber-500/20 px-3 py-2 mb-4">
          <AlertTriangle className="size-3.5 text-amber-400 shrink-0" />
          <div className="flex-1">
            <p className="text-xs font-medium text-amber-300">
              Manual override: {scoreOverride}
            </p>
            <p className="text-[10px] text-amber-300/60 mt-0.5">
              Calculated score would be {calculatedScore}
            </p>
          </div>
        </div>
      )}

      <Separator className="mb-3" />

      {/* Factors breakdown */}
      <div className="space-y-1.5">
        {factors.map((factor) => (
          <div
            key={factor.label}
            className={`flex items-center justify-between rounded-md px-2.5 py-1.5 transition-colors ${
              factor.met
                ? "bg-white/[0.02]"
                : "bg-transparent opacity-50"
            }`}
          >
            <div className="flex items-center gap-2">
              {factor.met ? (
                <Check className="size-3.5 text-green-400" />
              ) : (
                <X className="size-3.5 text-muted-foreground/50" />
              )}
              <span className="text-xs text-foreground">{factor.label}</span>
            </div>
            <Badge
              variant={factor.met ? "default" : "outline"}
              className={`text-[10px] h-4 px-1.5 ${
                factor.met
                  ? "bg-green-500/20 text-green-300 border-green-500/30"
                  : "text-muted-foreground/50"
              }`}
            >
              +{factor.points}
            </Badge>
          </div>
        ))}
      </div>

      {/* Total */}
      <Separator className="mt-3 mb-2.5" />
      <div className="flex items-center justify-between px-2.5">
        <div className="flex items-center gap-1.5">
          <Zap className={`size-3.5 ${getScoreColor(calculatedScore)}`} />
          <span className="text-xs font-medium text-foreground">
            Calculated Total
          </span>
        </div>
        <span className={`text-sm font-bold ${getScoreColor(calculatedScore)}`}>
          {calculatedScore}/100
        </span>
      </div>
    </div>
  )
}
