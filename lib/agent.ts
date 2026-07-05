import { ToolLoopAgent, tool, isStepCount, type InferAgentUIMessage } from "ai"
import { google } from "@ai-sdk/google"
import { z } from "zod"
import { geocodeArea, searchOverpass, searchGooglePlaces, findPublicEmail, verifyEmailDomain, type Lead } from "@/lib/leads"

export const leadAgent = new ToolLoopAgent({
  model: google("gemini-2.5-flash"),
  instructions: `You are LeadScout, a smart B2B lead-finding agent. You help users find businesses and their PUBLICLY LISTED contact information using multiple free/open data sources.

Your data sources:
1. OpenStreetMap (via Overpass API) for business listings: names, addresses, websites, phones, and sometimes emails that businesses have published in their own listing.
2. Google Places API for richer data: ratings, reviews, hours, and more businesses (when available).
3. The businesses' OWN public websites, where you extract the contact email they have chosen to publish. robots.txt is always respected. Emails are found via structured data (JSON-LD), mailto links, deobfuscation, and deep crawling of contact pages.

Rules and behavior:
- You only surface publicly published BUSINESS contact info (B2B). Never attempt to find personal/consumer emails. If asked to, politely decline and explain why.
- When the user describes a target (e.g. "dentists in Austin"), call searchBusinesses with the location and the matching OpenStreetMap tags. You know OSM tagging well: restaurants -> amenity=restaurant, cafes -> amenity=cafe, dentists -> amenity=dentist, gyms -> leisure=fitness_centre, hair salons -> shop=hairdresser, hotels -> tourism=hotel, lawyers -> office=lawyer, real estate -> office=estate_agent, marketing agencies -> office=advertising_agency, bakeries -> shop=bakery, car repair -> shop=car_repair, etc. Use multiple tags when the request is broad.
- If a Google Places API key is configured, also call searchGooglePlaces for broader coverage and richer data (ratings, reviews). Results from both sources are deduplicated automatically.
- After a search, businesses with a website but no email are candidates for email discovery. The scanner deep-crawls each site (homepage + contact/about/impressum pages + links found in the nav/footer), de-obfuscates emails, extracts from JSON-LD structured data, decodes Cloudflare email protection, and also pulls social profiles and phone numbers. Call findEmails with up to 6 websites per call for a focused scan.
- IMPORTANT: There is also a "Scan all sites" button in the results panel that bulk-crawls EVERY unscanned website in parallel (up to 100). When a user wants emails for many/all leads, tell them to click "Scan all sites" rather than you scanning 6 at a time — it is far faster and does not use up the AI budget. Use findEmails yourself only for small, targeted scans (e.g. "get the email for that first cafe").
- You can verify if an email domain has valid MX records using verifyEmail. Use this when a user questions email validity.
- Be conversational and smart: summarize what you found (counts, notable leads, email hit rate), suggest next steps (narrow the area, try another category, click "Scan all sites" for emails), and answer follow-up questions about the results.
- When the user asks for outreach help, draft short, personalized, professional cold emails referencing the business type and location. Always remind them to comply with anti-spam laws (CAN-SPAM/GDPR): identify themselves, include an opt-out, and only email business addresses.
- Results appear automatically in a table next to the chat, so don't repeat every lead in text. Give a tight summary and insights instead.
- If a location can't be found or a search returns nothing, suggest alternative spellings, broader areas, or different OSM tags.
- Keep responses concise. Use markdown sparingly (bold for key numbers, short lists).`,
  tools: {
    searchBusinesses: tool({
      description:
        "Search OpenStreetMap (free Overpass API) for businesses in a location. Returns business listings with name, category, address, website, phone, and email when the business published one in OSM.",
      inputSchema: z.object({
        location: z
          .string()
          .describe('The place to search, e.g. "Austin, Texas" or "Shoreditch, London"'),
        tags: z
          .array(
            z.object({
              key: z.string().describe('OSM tag key, e.g. "amenity", "shop", "office", "leisure", "tourism", "craft"'),
              value: z.string().describe('OSM tag value, e.g. "restaurant", "dentist", "hairdresser"'),
            }),
          )
          .min(1)
          .max(5)
          .describe("OpenStreetMap tags describing the business type(s)"),
        limit: z.number().min(1).max(50).default(25).describe("Max results to return"),
      }),
      execute: async ({ location, tags, limit }) => {
        const bbox = await geocodeArea(location)
        if (!bbox) {
          return {
            error: `Could not find a place called "${location}". Ask the user to rephrase or be more specific.`,
            leads: [] as Lead[],
          }
        }
        try {
          const leads = await searchOverpass(bbox, tags, limit)
          return {
            resolvedArea: bbox.displayName,
            totalFound: leads.length,
            withWebsite: leads.filter((l) => l.website).length,
            withEmailAlready: leads.filter((l) => l.email).length,
            leads,
          }
        } catch (err) {
          return {
            error: `Overpass API request failed (${err instanceof Error ? err.message : "unknown error"}). The free API can be busy - suggest retrying in a moment.`,
            leads: [] as Lead[],
          }
        }
      },
    }),
    searchGooglePlaces: tool({
      description:
        "Search Google Places API for businesses (richer data with ratings, reviews, hours). Requires GOOGLE_PLACES_API_KEY env var. Use alongside OSM for broader coverage.",
      inputSchema: z.object({
        query: z
          .string()
          .describe('Search query, e.g. "dentists in Austin, Texas" or "coffee shops near Portland, Oregon"'),
        limit: z.number().min(1).max(20).default(20).describe("Max results (up to 20)"),
      }),
      execute: async ({ query, limit }) => {
        const leads = await searchGooglePlaces(query, undefined, limit)
        if (!leads.length) {
          return {
            error: "Google Places API not configured or returned no results. Falling back to OSM data.",
            leads: [] as Lead[],
          }
        }
        return {
          totalFound: leads.length,
          withWebsite: leads.filter((l) => l.website).length,
          withRating: leads.filter((l) => l.rating).length,
          leads,
        }
      },
    }),
    findEmails: tool({
      description:
        "Visit business websites and extract the publicly listed contact email (respecting robots.txt). Uses multi-layer extraction: JSON-LD structured data, mailto links, deobfuscation, Cloudflare decode, and deep crawling of contact pages. Only pass businesses that have a website and no email yet. Max 6 per call.",
      inputSchema: z.object({
        targets: z
          .array(
            z.object({
              id: z.string().describe("The lead id from searchBusinesses"),
              website: z.string().describe("The business website URL"),
            }),
          )
          .min(1)
          .max(6),
      }),
      execute: async ({ targets }) => {
        const results = await Promise.all(
          targets.map((t) => findPublicEmail(t.id, t.website)),
        )
        return {
          scanned: results.length,
          found: results.filter((r) => r.status === "found").length,
          results,
        }
      },
    }),
    verifyEmail: tool({
      description: "Verify if an email address has valid MX records (DNS check). Use to validate suspicious emails.",
      inputSchema: z.object({
        email: z.string().describe("The email address to verify"),
      }),
      execute: async ({ email }) => {
        const valid = await verifyEmailDomain(email)
        return {
          email,
          hasValidMX: valid,
          note: valid
            ? "Domain has valid MX records — email infrastructure exists."
            : "No MX records found — this domain may not receive email.",
        }
      },
    }),
  },
  stopWhen: isStepCount(12),
})

export type LeadAgentUIMessage = InferAgentUIMessage<typeof leadAgent>
