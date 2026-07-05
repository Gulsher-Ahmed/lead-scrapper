export type Socials = {
  instagram?: string
  facebook?: string
  linkedin?: string
  twitter?: string
}

export type ScanStatus = "idle" | "scanning" | "found" | "not-found" | "unreachable"

export type Lead = {
  id: string
  name: string
  category: string
  address: string
  website?: string
  phone?: string
  email?: string
  emailSource?: string
  allEmails?: string[]
  socials?: Socials
  scanStatus?: ScanStatus
  lat: number
  lon: number
  rating?: number
  reviewCount?: number
  openNow?: boolean
  placeId?: string
  source?: "osm" | "google" | "merged"
}
