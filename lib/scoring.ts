// Auto-scoring logic for leads. Score range: 0-100.
// Based on data completeness and quality signals.

export type ScoreBreakdown = {
  total: number
  factors: Array<{ label: string; points: number; met: boolean }>
}

export function computeLeadScore(lead: {
  email?: string | null
  website?: string | null
  phone?: string | null
  socials?: Record<string, string> | null
  scanStatus?: string | null
  allEmails?: string[] | null
  rating?: number | null
  reviewCount?: number | null
}): ScoreBreakdown {
  const factors: ScoreBreakdown["factors"] = []

  const hasEmail = !!lead.email
  factors.push({ label: "Has email", points: 20, met: hasEmail })

  const hasWebsite = !!lead.website
  factors.push({ label: "Has website", points: 15, met: hasWebsite })

  const hasPhone = !!lead.phone
  factors.push({ label: "Has phone", points: 10, met: hasPhone })

  const hasSocials = !!(lead.socials && Object.keys(lead.socials).length > 0)
  factors.push({ label: "Has social profiles", points: 5, met: hasSocials })

  const emailVerified = lead.scanStatus === "found"
  factors.push({ label: "Email verified from site", points: 10, met: emailVerified })

  const multipleEmails = (lead.allEmails?.length ?? 0) > 1
  factors.push({ label: "Multiple contact emails", points: 5, met: multipleEmails })

  const hasRating = (lead.rating ?? 0) >= 4.0
  factors.push({ label: "High rating (4+)", points: 5, met: hasRating })

  const isActive = (lead.reviewCount ?? 0) > 10
  factors.push({ label: "Active business (10+ reviews)", points: 5, met: isActive })

  const unreachable = lead.scanStatus === "unreachable"
  factors.push({ label: "Site unreachable", points: -5, met: unreachable })

  const noSite = !lead.website && !lead.email
  factors.push({ label: "No web presence", points: -10, met: noSite })

  const total = Math.max(0, Math.min(100, factors.reduce((sum, f) => sum + (f.met ? f.points : 0), 0)))

  return { total, factors }
}

export function computeScore(lead: Parameters<typeof computeLeadScore>[0]): number {
  return computeLeadScore(lead).total
}
