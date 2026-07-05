import { pgTable, text, timestamp, boolean, serial, integer, jsonb, index } from 'drizzle-orm/pg-core'

// --- Better Auth required tables -------------------------------------------
// Column names are camelCase to match Better Auth's defaults. Do not rename.

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
})

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt'),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow(),
  updatedAt: timestamp('updatedAt').defaultNow(),
})

// --- App tables ------------------------------------------------------------
// All app tables carry a plain `userId` for per-user scoping (no FK by design).

// A named collection of leads (e.g. "Portland Coffee Shops").
export const lists = pgTable(
  'lists',
  {
    id: serial('id').primaryKey(),
    userId: text('userId').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    color: text('color').notNull().default('emerald'),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
    updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  },
  (t) => [index('lists_user_idx').on(t.userId)],
)

// A saved lead. `dedupeKey` is a normalized identity (email > domain > osm id)
// used to detect the same business across different lists.
export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    userId: text('userId').notNull(),
    listId: integer('listId').notNull(),

    // Identity / dedupe
    dedupeKey: text('dedupeKey').notNull(),
    osmId: text('osmId'),

    // Core business data
    name: text('name').notNull(),
    category: text('category'),
    address: text('address'),
    lat: text('lat'),
    lon: text('lon'),
    website: text('website'),
    phone: text('phone'),
    email: text('email'),
    allEmails: jsonb('allEmails').$type<string[]>(),
    socials: jsonb('socials').$type<Record<string, string>>(),

    // Enrichment / scan
    scanStatus: text('scanStatus'), // found | not-found | unreachable | null
    emailSource: text('emailSource'),

    // Lead management
    stage: text('stage').notNull().default('new'), // new|contacted|qualified|won|lost
    score: integer('score').notNull().default(0),
    scoreOverride: integer('scoreOverride'), // manual override, wins if set
    disqualifyReason: text('disqualifyReason'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    notes: text('notes'),

    createdAt: timestamp('createdAt').notNull().defaultNow(),
    updatedAt: timestamp('updatedAt').notNull().defaultNow(),
  },
  (t) => [
    index('leads_user_idx').on(t.userId),
    index('leads_list_idx').on(t.listId),
    index('leads_dedupe_idx').on(t.userId, t.dedupeKey),
  ],
)

// Timestamped history of everything that happens to a lead.
export const activities = pgTable(
  'activities',
  {
    id: serial('id').primaryKey(),
    userId: text('userId').notNull(),
    leadId: integer('leadId').notNull(),
    type: text('type').notNull(), // created|stage_changed|scored|tagged|note|scanned|moved
    message: text('message').notNull(),
    createdAt: timestamp('createdAt').notNull().defaultNow(),
  },
  (t) => [index('activities_lead_idx').on(t.leadId)],
)

export type ListRow = typeof lists.$inferSelect
export type LeadRow = typeof leads.$inferSelect
export type ActivityRow = typeof activities.$inferSelect
