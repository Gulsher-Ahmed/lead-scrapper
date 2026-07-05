// Server-side utilities for finding business leads from multiple free/open data sources.
// - Geocoding: Nominatim (OpenStreetMap) - free, no API key
// - Business data: Overpass API (OpenStreetMap) - free, no API key
// - Business data: Google Places API (via GOOGLE_PLACES_API_KEY env) - richer data
// - Emails: publicly published contact emails on the business's own website,
//   fetched while respecting robots.txt, with deobfuscation and pattern matching.

export type Lead = {
  id: string
  name: string
  category: string
  address: string
  website?: string
  phone?: string
  email?: string
  emailSource?: string
  lat: number
  lon: number
  rating?: number
  reviewCount?: number
  openNow?: boolean
  placeId?: string
}

// Rotating user agents to avoid being blocked
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
]

const BOT_USER_AGENT = "LeadScout/1.0 (open-data B2B lead finder; contact via app)"

function getRandomUserAgent(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)]
}

type BoundingBox = {
  south: number
  west: number
  north: number
  east: number
  displayName: string
}

export async function geocodeArea(place: string): Promise<BoundingBox | null> {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    place,
  )}&format=json&limit=1`
  const res = await fetchWithRetry(url, {
    headers: { "User-Agent": BOT_USER_AGENT },
  })
  if (!res.ok) return null
  const data = (await res.json()) as Array<{
    boundingbox: [string, string, string, string]
    display_name: string
  }>
  if (!data.length) return null
  const [south, north, west, east] = data[0].boundingbox.map(Number)
  return { south, west, north, east, displayName: data[0].display_name }
}

export type OsmTag = { key: string; value: string }

export async function searchOverpass(
  bbox: BoundingBox,
  tags: OsmTag[],
  limit: number,
): Promise<Lead[]> {
  const bboxStr = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  const clauses = tags
    .map(
      (t) =>
        `nwr["${sanitizeTag(t.key)}"="${sanitizeTag(t.value)}"]["name"](${bboxStr});`,
    )
    .join("\n")
  const query = `[out:json][timeout:25];(${clauses});out center tags ${Math.min(limit, 60)};`

  const res = await fetchWithRetry("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": BOT_USER_AGENT,
    },
    body: `data=${encodeURIComponent(query)}`,
  })
  if (!res.ok) {
    throw new Error(`Overpass API error: ${res.status}`)
  }
  const data = (await res.json()) as {
    elements: Array<{
      type: string
      id: number
      lat?: number
      lon?: number
      center?: { lat: number; lon: number }
      tags?: Record<string, string>
    }>
  }

  const leads: Lead[] = []
  for (const el of data.elements) {
    const t = el.tags
    if (!t?.name) continue
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (lat == null || lon == null) continue

    const addressParts = [
      t["addr:housenumber"] && t["addr:street"]
        ? `${t["addr:housenumber"]} ${t["addr:street"]}`
        : t["addr:street"],
      t["addr:city"],
      t["addr:postcode"],
    ].filter(Boolean)

    const website = normalizeUrl(t.website || t["contact:website"])
    const osmEmail = t.email || t["contact:email"]

    leads.push({
      id: `${el.type}-${el.id}`,
      name: t.name,
      category:
        t.amenity || t.shop || t.leisure || t.tourism || t.office || t.craft || "business",
      address: addressParts.join(", ") || "Address not listed on OSM",
      website,
      phone: t.phone || t["contact:phone"],
      email: osmEmail ? osmEmail.toLowerCase() : undefined,
      emailSource: osmEmail ? "OpenStreetMap listing" : undefined,
      lat,
      lon,
    })
  }
  return leads.slice(0, limit)
}

// ===== Google Places API Integration =====

export async function searchGooglePlaces(
  query: string,
  location?: { lat: number; lng: number; radius?: number },
  limit: number = 20,
): Promise<Lead[]> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY
  if (!apiKey) return []

  const body: Record<string, unknown> = {
    textQuery: query,
    maxResultCount: Math.min(limit, 20),
    languageCode: "en",
  }

  if (location) {
    body.locationBias = {
      circle: {
        center: { latitude: location.lat, longitude: location.lng },
        radius: location.radius ?? 5000,
      },
    }
  }

  const res = await fetchWithRetry(
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.websiteUri,places.nationalPhoneNumber,places.internationalPhoneNumber,places.location,places.types,places.rating,places.userRatingCount,places.currentOpeningHours",
      },
      body: JSON.stringify(body),
    },
  )

  if (!res.ok) return []
  const data = (await res.json()) as {
    places?: Array<{
      id: string
      displayName?: { text: string }
      formattedAddress?: string
      websiteUri?: string
      nationalPhoneNumber?: string
      internationalPhoneNumber?: string
      location?: { latitude: number; longitude: number }
      types?: string[]
      rating?: number
      userRatingCount?: number
      currentOpeningHours?: { openNow?: boolean }
    }>
  }

  if (!data.places) return []

  return data.places.map((p) => ({
    id: `gplace-${p.id}`,
    name: p.displayName?.text ?? "Unknown",
    category: mapGoogleType(p.types),
    address: p.formattedAddress ?? "",
    website: p.websiteUri,
    phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber,
    lat: p.location?.latitude ?? 0,
    lon: p.location?.longitude ?? 0,
    rating: p.rating,
    reviewCount: p.userRatingCount,
    openNow: p.currentOpeningHours?.openNow,
    placeId: p.id,
  }))
}

function mapGoogleType(types?: string[]): string {
  if (!types?.length) return "business"
  const typeMap: Record<string, string> = {
    restaurant: "restaurant",
    cafe: "cafe",
    bar: "bar",
    bakery: "bakery",
    gym: "gym",
    dentist: "dentist",
    doctor: "doctor",
    pharmacy: "pharmacy",
    lawyer: "lawyer",
    accounting: "accounting",
    real_estate_agency: "real_estate",
    insurance_agency: "insurance",
    hair_care: "hairdresser",
    spa: "spa",
    lodging: "hotel",
    car_repair: "car_repair",
    store: "shop",
    shopping_mall: "mall",
  }
  for (const t of types) {
    if (typeMap[t]) return typeMap[t]
  }
  return types[0]?.replace(/_/g, " ") ?? "business"
}

// ===== Robust Fetching with Retry & Backoff =====

async function fetchWithRetry(
  url: string,
  opts: RequestInit,
  maxRetries: number = 3,
): Promise<Response> {
  // Extract timeout from signal so we can create fresh signals per attempt
  const timeoutMs = 15000
  let lastError: Error | undefined
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const attemptOpts = { ...opts, signal: AbortSignal.timeout(timeoutMs) }
      const res = await fetch(url, attemptOpts)
      if (res.status === 429) {
        const retryAfter = res.headers.get("Retry-After")
        const waitMs = retryAfter
          ? parseInt(retryAfter) * 1000
          : Math.min(1000 * Math.pow(2, attempt) + Math.random() * 1000, 30000)
        await sleep(waitMs)
        continue
      }
      return res
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt < maxRetries - 1) {
        await sleep(Math.min(1000 * Math.pow(2, attempt) + Math.random() * 500, 10000))
      }
    }
  }
  throw lastError ?? new Error("fetchWithRetry exhausted")
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function sanitizeTag(s: string): string {
  return s.replace(/["\\\][;]/g, "").trim()
}

function normalizeUrl(url?: string): string | undefined {
  if (!url) return undefined
  const trimmed = url.trim()
  if (!trimmed) return undefined
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

// ===== Public email discovery (robots.txt-respecting, robust) =====

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
const JUNK_ENDINGS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js", ".woff", ".woff2", ".ttf", ".eot"]
const JUNK_DOMAINS = [
  "example.com",
  "sentry.io",
  "sentry-next.wixpress.com",
  "wixpress.com",
  "domain.com",
  "email.com",
  "yourdomain.com",
  "sentry.wixpress.com",
  "schema.org",
  "w3.org",
  "googleapis.com",
  "google.com",
  "facebook.com",
  "twitter.com",
  "instagram.com",
  "linkedin.com",
  "apple.com",
  "microsoft.com",
  "wordpress.org",
  "gravatar.com",
  "cloudflare.com",
]

// Expanded list of known generic inboxes (best to contact)
const GENERIC_INBOX =
  /^(info|contact|hello|hi|office|mail|admin|enquiries|inquiries|bookings|booking|reservations|sales|support|team|help|hola|kontakt|shop|orders|service|general|reception|front\.?desk|appointments|billing|accounts|press|media|marketing|partnerships|careers|jobs|hr)@/

// Personal email patterns that are still valid but lower priority than generic
const PERSONAL_EMAIL = /^[a-z]+\.[a-z]+@|^[a-z]{2,}\d*@/

// Common contact page paths to try (expanded)
const CONTACT_PATHS = [
  "/contact",
  "/contact-us",
  "/contactus",
  "/about",
  "/about-us",
  "/aboutus",
  "/impressum",
  "/kontakt",
  "/connect",
  "/reach-us",
  "/get-in-touch",
  "/support",
  "/help",
  "/team",
  "/our-team",
  "/staff",
  "/people",
  "/legal",
  "/privacy",
  "/imprint",
  "/datenschutz",
  "/contacto",
  "/nous-contacter",
]

// robots.txt cache to avoid re-fetching for the same domain
const robotsCache = new Map<string, { allowed: Set<string>; disallowed: string[] }>()

async function getRobotsRules(origin: string): Promise<{ disallowed: string[] }> {
  if (robotsCache.has(origin)) return robotsCache.get(origin)!
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": BOT_USER_AGENT },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) {
      robotsCache.set(origin, { allowed: new Set(), disallowed: [] })
      return { disallowed: [] }
    }
    const text = await res.text()
    const lines = text.split(/\r?\n/)
    let appliesToUs = false
    const disallowed: string[] = []
    for (const raw of lines) {
      const line = raw.split("#")[0].trim()
      if (!line) continue
      const [rawKey, ...rest] = line.split(":")
      const key = rawKey.trim().toLowerCase()
      const value = rest.join(":").trim()
      if (key === "user-agent") {
        appliesToUs = value === "*"
      } else if (key === "disallow" && appliesToUs) {
        if (value) disallowed.push(value)
      }
    }
    robotsCache.set(origin, { allowed: new Set(), disallowed })
    return { disallowed }
  } catch {
    robotsCache.set(origin, { allowed: new Set(), disallowed: [] })
    return { disallowed: [] }
  }
}

async function isPathAllowed(origin: string, path: string): Promise<boolean> {
  const { disallowed } = await getRobotsRules(origin)
  return !disallowed.some((rule) => path.startsWith(rule.replace(/\*.*$/, "")))
}

async function fetchPageText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": getRandomUserAgent(),
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Accept-Encoding": "gzip, deflate, br",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
      signal: AbortSignal.timeout(10000),
      redirect: "follow",
    })
    if (!res.ok) return null
    const contentType = res.headers.get("content-type") || ""
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) return null
    const text = await res.text()
    return text.slice(0, 600000)
  } catch {
    return null
  }
}

// ===== Email Extraction — Multi-layer approach =====

/** Decode common email obfuscation before matching */
function deobfuscate(html: string): string {
  let s = html
  // Decode JSON-style unicode escapes
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  )
  // Numeric + named HTML entities for @ and .
  s = s.replace(/&#0*64;|&commat;|&#x40;/gi, "@")
  s = s.replace(/&#0*46;|&period;|&#x2e;/gi, ".")
  // [at] / (at) / {at} with optional spaces
  s = s.replace(/\s*[\[({]\s*at\s*[\])}]\s*/gi, "@")
  // [dot] / (dot) / {dot} with optional spaces
  s = s.replace(/\s*[\[({]\s*dot\s*[\])}]\s*/gi, ".")
  // " AT " / " DOT " in uppercase with spaces
  s = s.replace(/\s+AT\s+/g, "@")
  s = s.replace(/\s+DOT\s+/g, ".")
  // Reverse text obfuscation (some sites use CSS direction:rtl)
  // moc.elpmaxe@ofni -> info@example.com (detect and reverse)
  const reversed = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) || []
  for (const candidate of reversed) {
    const parts = candidate.split("@")
    if (parts.length === 2 && parts[1].startsWith("moc.")) {
      const fixed = parts[0].split("").reverse().join("") + "@" + parts[1].split("").reverse().join("")
      s = s.replace(candidate, fixed)
    }
  }
  return s
}

/** Extract emails from structured data (JSON-LD, microdata) */
function extractStructuredEmails(html: string): string[] {
  const emails: string[] = []

  // JSON-LD structured data
  const jsonLdMatches = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || []
  for (const block of jsonLdMatches) {
    const content = block.replace(/<script[^>]*>|<\/script>/gi, "")
    try {
      const data = JSON.parse(content)
      const extractFromObj = (obj: Record<string, unknown>) => {
        if (typeof obj.email === "string") {
          const e = obj.email.replace(/^mailto:/i, "").toLowerCase()
          if (isValidEmail(e)) emails.push(e)
        }
        if (typeof obj.contactPoint === "object" && obj.contactPoint) {
          const cp = obj.contactPoint as Record<string, unknown>
          if (typeof cp.email === "string") {
            const e = cp.email.replace(/^mailto:/i, "").toLowerCase()
            if (isValidEmail(e)) emails.push(e)
          }
        }
        if (Array.isArray(obj.contactPoint)) {
          for (const cp of obj.contactPoint) {
            if (typeof cp?.email === "string") {
              const e = cp.email.replace(/^mailto:/i, "").toLowerCase()
              if (isValidEmail(e)) emails.push(e)
            }
          }
        }
      }
      if (Array.isArray(data)) {
        for (const item of data) extractFromObj(item)
      } else {
        extractFromObj(data)
      }
    } catch {
      // malformed JSON-LD, extract with regex
      const jsonEmails = content.match(EMAIL_REGEX) || []
      for (const e of jsonEmails) {
        if (isValidEmail(e.toLowerCase())) emails.push(e.toLowerCase())
      }
    }
  }

  // Microdata itemprop="email"
  const microdataMatches = html.match(/itemprop=["']email["'][^>]*content=["']([^"']+)["']/gi) || []
  for (const m of microdataMatches) {
    const contentMatch = m.match(/content=["']([^"']+)["']/)
    if (contentMatch) {
      const e = contentMatch[1].replace(/^mailto:/i, "").toLowerCase()
      if (isValidEmail(e)) emails.push(e)
    }
  }

  // href="mailto:" in itemprop context
  const propMailtos = html.match(/itemprop=["']email["'][^>]*href=["']mailto:([^"'?]+)["']/gi) || []
  for (const m of propMailtos) {
    const href = m.match(/mailto:([^"'?]+)/)
    if (href) {
      const e = decodeURIComponent(href[1]).toLowerCase()
      if (isValidEmail(e)) emails.push(e)
    }
  }

  return emails
}

/** Extract emails from meta tags and visible text patterns */
function extractMetaEmails(html: string): string[] {
  const emails: string[] = []

  // og:email or contact meta tags
  const metaMatches = html.match(/<meta[^>]*(?:name|property)=["'][^"']*email[^"']*["'][^>]*content=["']([^"']+)["']/gi) || []
  for (const m of metaMatches) {
    const content = m.match(/content=["']([^"']+)["']/)
    if (content) {
      const e = content[1].toLowerCase()
      if (isValidEmail(e)) emails.push(e)
    }
  }

  return emails
}

function extractEmails(html: string): string[] {
  const found = new Set<string>()

  // 1. Structured data (highest quality)
  for (const e of extractStructuredEmails(html)) found.add(e)

  // 2. Meta tags
  for (const e of extractMetaEmails(html)) found.add(e)

  // 3. mailto links (very reliable)
  const source = deobfuscate(html)
  const mailtoMatches = source.match(/mailto:([^"'?\s>]+)/gi) || []
  for (const m of mailtoMatches) {
    try {
      const email = decodeURIComponent(m.replace(/^mailto:/i, "")).toLowerCase()
      if (isValidEmail(email)) found.add(email)
    } catch {
      // ignore malformed URI encodings
    }
  }

  // 4. href="mailto:" patterns (another form)
  const hrefMailtos = source.match(/href=["']mailto:([^"'?]+)/gi) || []
  for (const m of hrefMailtos) {
    try {
      const email = decodeURIComponent(m.replace(/^href=["']mailto:/i, "")).toLowerCase()
      if (isValidEmail(email)) found.add(email)
    } catch { /* skip */ }
  }

  // 5. General regex scan on deobfuscated text
  const matches = source.match(EMAIL_REGEX) || []
  for (const m of matches) {
    const email = m.toLowerCase()
    if (isValidEmail(email)) found.add(email)
  }

  // 6. Data attributes that might contain emails
  const dataMatches = source.match(/data-(?:email|contact|mail)=["']([^"']+)["']/gi) || []
  for (const m of dataMatches) {
    const val = m.match(/=["']([^"']+)["']/)
    if (val) {
      const email = val[1].toLowerCase()
      if (isValidEmail(email)) found.add(email)
    }
  }

  // 7. CF email protection decode (Cloudflare)
  const cfMatches = source.match(/data-cfemail=["']([a-f0-9]+)["']/gi) || []
  for (const m of cfMatches) {
    const hex = m.match(/["']([a-f0-9]+)["']/)
    if (hex) {
      const decoded = decodeCfEmail(hex[1])
      if (decoded && isValidEmail(decoded)) found.add(decoded)
    }
  }

  return [...found]
}

/** Decode Cloudflare's email protection encoding */
function decodeCfEmail(encoded: string): string | null {
  try {
    const key = parseInt(encoded.substring(0, 2), 16)
    let email = ""
    for (let i = 2; i < encoded.length; i += 2) {
      const charCode = parseInt(encoded.substring(i, i + 2), 16) ^ key
      email += String.fromCharCode(charCode)
    }
    return email.toLowerCase()
  } catch {
    return null
  }
}

/** Rank emails: domain-matching generic inboxes first, penalize noreply. */
function rankEmails(emails: string[], website: string): string[] {
  let siteDomain = ""
  try {
    siteDomain = new URL(website).hostname.replace(/^www\./, "")
  } catch {
    // keep empty
  }
  return [...emails].sort((a, b) => score(b) - score(a))
  function score(e: string): number {
    let s = 0
    const domain = e.split("@")[1]
    // Strong preference for emails on the business's own domain
    if (siteDomain && domain === siteDomain) s += 5
    // Subdomain match (e.g., mail.business.com)
    if (siteDomain && domain?.endsWith(`.${siteDomain}`)) s += 3
    // Generic inbox pattern (info@, contact@, etc.)
    if (GENERIC_INBOX.test(e)) s += 3
    // Personal emails (first.last@) are valid but lower priority
    if (PERSONAL_EMAIL.test(e)) s += 1
    // Heavy penalty for noreply/test addresses
    if (/(noreply|no-reply|donotreply|do-not-reply|mailer-daemon|postmaster|example|test|demo|unsubscribe|bounce)@/.test(e)) s -= 10
    // Penalty for emails that look auto-generated (lots of numbers)
    if (/\d{4,}/.test(e.split("@")[0])) s -= 3
    return s
  }
}

const SOCIAL_PATTERNS: Array<[keyof Socials, RegExp]> = [
  ["instagram", /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9_.]{2,30}\/?(?=["'\s<)])/],
  ["facebook", /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9_.\-]{2,60}\/?(?=["'\s<)])/],
  ["linkedin", /https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9_\-%.]{2,80}\/?(?=["'\s<)])/],
  ["twitter", /https?:\/\/(?:www\.)?(?:twitter|x)\.com\/[a-zA-Z0-9_]{2,15}\/?(?=["'\s<)])/],
]

export type Socials = {
  instagram?: string
  facebook?: string
  linkedin?: string
  twitter?: string
}

function extractSocials(html: string, into: Socials): void {
  for (const [key, pattern] of SOCIAL_PATTERNS) {
    if (into[key]) continue
    const m = html.match(pattern)
    if (m) into[key] = m[0].replace(/\/$/, "")
  }
}

function extractPhone(html: string): string | undefined {
  // tel: links first (most reliable)
  const telMatch = html.match(/href=["']tel:([+0-9()\-.  ]{7,20})["']/i)
  if (telMatch) return telMatch[1].replace(/ /g, " ").trim()

  // Schema.org telephone property
  const schemaTel = html.match(/itemprop=["']telephone["'][^>]*content=["']([^"']+)["']/i)
  if (schemaTel) return schemaTel[1].trim()

  return undefined
}

/** Find same-origin links likely to be contact/about pages. */
function discoverContactPaths(html: string, origin: string): string[] {
  const paths = new Set<string>()
  const hrefs = html.match(/href=["']([^"'#]+)["']/gi) || []
  for (const raw of hrefs) {
    const href = raw.replace(/^href=["']/i, "").replace(/["']$/, "")
    if (!/contact|kontakt|about|impressum|team|reach|connect|support|help|info|who-we-are|our-story/i.test(href)) continue
    try {
      const u = new URL(href, origin)
      if (u.origin !== origin) continue
      if (u.pathname && u.pathname !== "/") paths.add(u.pathname)
    } catch {
      // ignore invalid URLs
    }
    if (paths.size >= 6) break
  }
  return [...paths]
}

/** Extract links from nav and footer specifically (these often contain contact links) */
function extractNavFooterLinks(html: string, origin: string): string[] {
  const paths = new Set<string>()

  // Try to find footer section
  const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/i)
  // Try to find nav section
  const navMatch = html.match(/<nav[\s\S]*?<\/nav>/i)

  const sections = [footerMatch?.[0], navMatch?.[0]].filter(Boolean) as string[]
  for (const section of sections) {
    const hrefs = section.match(/href=["']([^"'#]+)["']/gi) || []
    for (const raw of hrefs) {
      const href = raw.replace(/^href=["']/i, "").replace(/["']$/, "")
      try {
        const u = new URL(href, origin)
        if (u.origin !== origin) continue
        if (u.pathname && u.pathname !== "/" && u.pathname.length < 60) {
          paths.add(u.pathname)
        }
      } catch { /* skip */ }
    }
  }

  return [...paths].slice(0, 8)
}

function isValidEmail(email: string): boolean {
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return false
  if (email.length > 254) return false
  if (JUNK_ENDINGS.some((ext) => email.endsWith(ext))) return false
  const domain = email.split("@")[1]
  if (JUNK_DOMAINS.some((junk) => domain === junk || domain.endsWith(`.${junk}`))) return false
  // Reject emails with too many dots in local part (likely CSS classes or file paths)
  if (email.split("@")[0].split(".").length > 4) return false
  return true
}

export type ScanResult = {
  id: string
  status: "found" | "not-found" | "unreachable"
  email?: string
  allEmails?: string[]
  source?: string
  socials?: Socials
  sitePhone?: string
  pagesScanned?: number
}

/** Deep-scan a business website for publicly listed contact info.
 *  Crawls homepage + contact paths + discovered links (same origin, robots.txt respected). */
export async function scanWebsite(id: string, website: string): Promise<ScanResult> {
  let origin: string
  let homePath: string
  try {
    const u = new URL(website)
    origin = u.origin
    homePath = u.pathname && u.pathname !== "" ? u.pathname : "/"
  } catch {
    return { id, status: "unreachable" }
  }

  const emails = new Set<string>()
  const socials: Socials = {}
  let sitePhone: string | undefined
  let source: string | undefined
  let anyReachable = false
  let pagesScanned = 0

  const queue: string[] = [homePath]
  const seen = new Set<string>([homePath])
  const MAX_PAGES = 8

  while (queue.length && pagesScanned < MAX_PAGES) {
    const path = queue.shift()!
    const allowed = await isPathAllowed(origin, path)
    if (!allowed) continue
    const html = await fetchPageText(`${origin}${path}`)
    if (!html) continue
    anyReachable = true
    pagesScanned++

    const pageEmails = extractEmails(html)
    if (pageEmails.length && !source) source = `${origin}${path}`
    for (const e of pageEmails) emails.add(e)
    extractSocials(html, socials)
    if (!sitePhone) sitePhone = extractPhone(html)

    // From the homepage, discover all possible contact paths
    if (path === homePath) {
      const discovered = discoverContactPaths(html, origin)
      const navFooterLinks = extractNavFooterLinks(html, origin)

      // Merge all candidate paths: discovered links, nav/footer links, and common fallbacks
      const candidates = new Set([...discovered, ...navFooterLinks, ...CONTACT_PATHS])
      for (const p of candidates) {
        if (!seen.has(p)) {
          seen.add(p)
          queue.push(p)
        }
      }

      // If homepage already yielded emails, limit additional crawling
      if (emails.size > 0 && queue.length > 2) queue.length = 2
    }
  }

  const ranked = rankEmails([...emails], website)
  const hasSocials = Object.keys(socials).length > 0

  return {
    id,
    status: ranked.length ? "found" : anyReachable ? "not-found" : "unreachable",
    email: ranked[0],
    allEmails: ranked.length ? ranked : undefined,
    source,
    socials: hasSocials ? socials : undefined,
    sitePhone,
    pagesScanned,
  }
}

// Backwards-compatible alias used by the agent tool.
export type EmailResult = ScanResult

export async function findPublicEmail(id: string, website: string): Promise<EmailResult> {
  return scanWebsite(id, website)
}

// ===== MX Record Validation (lightweight check via DNS-over-HTTPS) =====

export async function verifyEmailDomain(email: string): Promise<boolean> {
  const domain = email.split("@")[1]
  if (!domain) return false
  try {
    const res = await fetch(
      `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`,
      { signal: AbortSignal.timeout(5000) },
    )
    if (!res.ok) return true // assume valid on error
    const data = (await res.json()) as { Answer?: Array<{ type: number }> }
    return !!(data.Answer && data.Answer.length > 0)
  } catch {
    return true // assume valid on network error
  }
}

// ===== Bulk operations =====

export async function bulkScanWebsites(
  targets: Array<{ id: string; website: string }>,
  concurrency: number = 6,
  onResult?: (result: ScanResult) => void,
): Promise<ScanResult[]> {
  const results: ScanResult[] = []
  let index = 0

  async function worker() {
    while (index < targets.length) {
      const target = targets[index++]
      try {
        const result = await scanWebsite(target.id, target.website)
        results.push(result)
        onResult?.(result)
      } catch {
        const errResult: ScanResult = { id: target.id, status: "unreachable" }
        results.push(errResult)
        onResult?.(errResult)
      }
      // Small delay between scans to be polite
      if (index < targets.length) await sleep(200 + Math.random() * 300)
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, targets.length) }, () => worker()),
  )
  return results
}
