// Drizzle schema for Neon Postgres. Server-only: never import from a client component.
// Vendors, categories, regions and rules are rows, not code, so admins can change them.
import { sql } from "drizzle-orm";
import type { TaskTicks } from "../../lib/event-tasks";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 10, scale: 2, mode: "number" });
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const vendors = pgTable("vendors", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownInventory: boolean("own_inventory").notNull().default(false),
  contactEmail: text("contact_email"),
  /** Hours the partner delivers/runs parties, "HH:MM" (Toronto); null = not set. */
  openTime: text("open_time"),
  closeTime: text("close_time"),
  // Stripe Connect is a later phase; field kept so payouts don't need a schema rewrite.
  stripeAccountId: text("stripe_account_id"),
  createdAt: created(),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  blurb: text("blurb").notNull().default(""),
  /** https link until photo uploads (R2) exist; null = the launch catalogue's photo. */
  image: text("image"),
});

export const regions = pgTable("regions", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

/** Where an item ships from and how its customer delivery fee is computed. */
export const dispatchProfiles = pgTable("dispatch_profiles", {
  id: text("id").primaryKey(),
  vendorId: text("vendor_id")
    .notNull()
    .references(() => vendors.id),
  name: text("name").notNull(),
  baseAddress: text("base_address").notNull(),
  /** Exact spot (from a lat/long finder); when set, routes start here instead of the address. */
  lat: numeric("lat", { mode: "number" }),
  lng: numeric("lng", { mode: "number" }),
  includedKm: numeric("included_km", { mode: "number" }).notNull(),
  perKm: money("per_km").notNull(),
  minimumFee: money("minimum_fee").notNull().default(0),
  trips: integer("trips").notNull().default(2),
  flatByCity: jsonb("flat_by_city").$type<Record<string, number>>(),
  contingencyPct: integer("contingency_pct").notNull().default(15),
  setupMinutes: integer("setup_minutes").notNull().default(30),
  teardownMinutes: integer("teardown_minutes").notNull().default(30),
  pickupAllowed: boolean("pickup_allowed").notNull().default(false),
  /** §10: deliveries farther than this need staff sign-off before payment; null = never. */
  reviewOverKm: numeric("review_over_km", { mode: "number" }),
  /** Service radius: farther addresses get no online price (staff quote instead); null = no limit. */
  maxKm: numeric("max_km", { mode: "number" }),
  /** Travel fees at or above this need a booking of at least longTripMinHours (staff may override); null = off. */
  longTripFee: money("long_trip_fee"),
  longTripMinHours: numeric("long_trip_min_hours", { mode: "number" }),
});

/** A bookable thing with its own calendar: one trailer, or a pool (drivers, coaches, chairs). */
export const resources = pgTable("resources", {
  id: text("id").primaryKey(),
  vendorId: text("vendor_id")
    .notNull()
    .references(() => vendors.id),
  name: text("name").notNull(),
  quantity: integer("quantity").notNull().default(1),
  bufferMinutes: integer("buffer_minutes").notNull().default(60),
  /**
   * The group this is one unit of, e.g. both gaming trailers point at "trailers". A booking for
   * the group is assigned to one member, so every trailer keeps its own calendar instead of
   * sharing a pooled count. Null for a resource that is not part of a group.
   */
  memberOf: text("member_of"),
  dispatchProfileId: text("dispatch_profile_id").references(() => dispatchProfiles.id),
  active: boolean("active").notNull().default(true),
});

export const listingKind = pgEnum("listing_kind", [
  "rental",
  "service",
  "retail",
  "personalized",
  "package",
  "quote",
]);
export const listingStatus = pgEnum("listing_status", ["draft", "published", "unavailable"]);
export const bookingMode = pgEnum("booking_mode", ["instant", "request", "quote"]);

export const listings = pgTable(
  "listings",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    vendorId: text("vendor_id")
      .notNull()
      .references(() => vendors.id),
    categoryId: text("category_id")
      .notNull()
      .references(() => categories.id),
    kind: listingKind("kind").notNull(),
    status: listingStatus("status").notNull().default("draft"),
    bookingMode: bookingMode("booking_mode").notNull().default("request"),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    price: money("price").notNull(),
    unit: text("unit").notNull(), // hour | event | item
    includedMinutes: integer("included_minutes"),
    minNoticeHours: integer("min_notice_hours").notNull().default(24),
    /** Retail only: units on hand (null = made to order / no limit). Rentals use resources. */
    stock: integer("stock"),
    /** Retail: working days to prepare before it can ship, be picked up or go out with a crew. */
    leadDays: integer("lead_days").notNull().default(0),
    supplierProductId: text("supplier_product_id"),
    sourceUrl: text("source_url"),
    images: jsonb("images").$type<string[]>().notNull().default([]),
    /** Footprint, power, surface, weather limits, accessories, etc. from the supplier sheet. */
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: created(),
  },
  (t) => [check("listings_stock_not_negative", sql`${t.stock} >= 0`)],
);

/** What a listing actually reserves. Packages list their real components here. */
export const listingComponents = pgTable(
  "listing_components",
  {
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id),
    resourceId: text("resource_id")
      .notNull()
      .references(() => resources.id),
    qty: integer("qty").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.resourceId] })],
);

/** Null columns mean "any"; most specific match wins (see resolveCommission). */
export const commissionRules = pgTable("commission_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: text("vendor_id").references(() => vendors.id),
  categoryId: text("category_id").references(() => categories.id),
  regionId: text("region_id").references(() => regions.id),
  rate: numeric("rate", { precision: 5, scale: 4, mode: "number" }).notNull(),
});

/** Staff-editable business values (start slots, deposit, add-on rules), one JSON row per key. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
});

/** Codes are stored upper-case; customers may type any case. */
export const coupons = pgTable(
  "coupons",
  {
    code: text("code").primaryKey(),
    kind: text("kind").notNull(), // fixed | percent
    amount: money("amount").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    minSubtotal: money("min_subtotal").notNull().default(0),
    fullPaymentOnly: boolean("full_payment_only").notNull().default(false),
    usageLimit: integer("usage_limit"),
    perCustomerLimit: integer("per_customer_limit"),
    /** Empty = every product. */
    listingIds: jsonb("listing_ids").$type<string[]>().notNull().default([]),
    categoryIds: jsonb("category_ids").$type<string[]>().notNull().default([]),
    active: boolean("active").notNull().default(true),
    /** Event-day weekdays (0 = Sunday); empty = any day. Mon–Thu offer = [1,2,3,4]. */
    weekdays: jsonb("weekdays").$type<number[]>().notNull().default([]),
    /** Event dates it never applies to (holidays), "YYYY-MM-DD". */
    excludedDates: jsonb("excluded_dates").$type<string[]>().notNull().default([]),
    /** May combine with the early full-payment saving; otherwise the bigger one wins. */
    stacksWithEarly: boolean("stacks_with_early").notNull().default(false),
    /** Legacy-quote adjustment locked to one customer email (null = anyone). */
    customerEmail: text("customer_email"),
    createdAt: created(),
  },
  (t) => [
    check("coupons_kind", sql`${t.kind} in ('fixed', 'percent')`),
    check("coupons_amount_positive", sql`${t.amount} > 0`),
  ],
);

/** A visitor who started the trailer checkout; saved at step 1 so staff can follow up. */
export const leads = pgTable("leads", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  city: text("city").notNull(),
  step: text("step").notNull().default("contact"),
  /** Staff pipeline: new → contacted → quoted → won / lost. Only staff change it. */
  stage: text("stage").notNull().default("new"),
  /** Partner request (quote-only items): what the supplier said, how long they hold it, their cost. */
  supplierStatus: text("supplier_status").notNull().default("not asked"),
  holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
  supplierCost: money("supplier_cost"),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  bookingId: uuid("booking_id").references(() => bookings.id),
  // Set only by the WordPress import; the unique key that makes a rerun a no-op.
  legacyId: text("legacy_id").unique(),
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A priced quote for a lead. Each version is a frozen snapshot (never edited); a new
 * version supersedes the open one. The customer accepts only the latest, by its link.
 */
export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id),
    version: integer("version").notNull(),
    lines: jsonb("lines").$type<{ name: string; qty: number; price: number }[]>().notNull(),
    subtotal: money("subtotal").notNull(),
    tax: money("tax").notNull(),
    total: money("total").notNull(),
    note: text("note"),
    /** sent → accepted, or sent → superseded by a newer version. */
    status: text("status").notNull().default("sent"),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: text("created_by").references(() => users.id),
    createdAt: created(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    unique("quotes_lead_version").on(t.leadId, t.version),
    check("quotes_status", sql`${t.status} in ('sent', 'accepted', 'superseded')`),
  ],
);

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  legacyId: text("legacy_id").unique(),
  createdAt: created(),
});

export const bookingStatus = pgEnum("booking_status", [
  "held",
  "pending_approval",
  "awaiting_payment",
  "confirmed",
  "cancelled",
  "completed",
]);

export const bookings = pgTable("bookings", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id),
  status: bookingStatus("status").notNull().default("held"),
  eventStart: timestamp("event_start", { withTimezone: true }).notNull(),
  eventEnd: timestamp("event_end", { withTimezone: true }).notNull(),
  address: text("address").notNull(),
  regionId: text("region_id").references(() => regions.id),
  holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
  // Totals snapshot at booking time; never recomputed from live prices.
  subtotal: money("subtotal").notNull(),
  discount: money("discount").notNull().default(0),
  delivery: money("delivery").notNull().default(0),
  tax: money("tax").notNull(),
  total: money("total").notNull(),
  amountPaid: money("amount_paid").notNull().default(0),
  stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
  /** Part of `discount` that came from this coupon (the rest is bundle savings). */
  couponCode: text("coupon_code").references(() => coupons.code),
  couponDiscount: money("coupon_discount").notNull().default(0),
  /** Part of `discount` that is the early full-payment saving (pre-tax equivalent of $50). */
  earlySaving: money("early_saving").notNull().default(0),
  paymentPlan: text("payment_plan").notNull().default("full"), // full | deposit
  /** Due now under the deposit plan (deposit + its tax); equals total for full payment. */
  depositDue: money("deposit_due").notNull().default(0),
  agreementSignedAt: timestamp("agreement_signed_at", { withTimezone: true }),
  /** Parking, gate codes, power, stairs: shown to the crew, entered by the customer. */
  accessNotes: text("access_notes"),
  /** §16 campaign attribution: utm_source/medium/campaign captured client-side at checkout. */
  source: jsonb("source").$type<Record<string, string>>(),
  legacyId: text("legacy_id").unique(),
  createdAt: created(),
});

/** Money received for a booking. Until Stripe is wired, staff record payments taken by hand. */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    amount: money("amount").notNull(),
    method: text("method").notNull(), // "manual" now; "stripe" later
    /** E-transfer number, receipt id, etc., so the payment can be reconciled. */
    reference: text("reference").notNull(),
    recordedBy: text("recorded_by").references(() => users.id),
    createdAt: created(),
  },
  (t) => [
    check("payments_amount_positive", sql`${t.amount} > 0`),
    // The same reference twice is one payment (double click, re-entry).
    unique("payments_booking_reference").on(t.bookingId, t.reference),
  ],
);

/**
 * Money given back on a cancelled booking. Stripe payments are refunded through Stripe
 * (`stripeRefundId` set); manual ones are paid back by hand and only recorded here.
 */
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id),
    amount: money("amount").notNull(),
    reason: text("reason").notNull(),
    stripeRefundId: text("stripe_refund_id").unique(),
    recordedBy: text("recorded_by").references(() => users.id),
    createdAt: created(),
  },
  (t) => [check("refunds_amount_positive", sql`${t.amount} > 0`)],
);

export const itemApproval = pgEnum("item_approval", ["confirmed", "pending", "declined"]);

export const bookingItems = pgTable("booking_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  qty: integer("qty").notNull(),
  unitPrice: money("unit_price").notNull(),
  lineTotal: money("line_total").notNull(),
  deliveryFee: money("delivery_fee").notNull().default(0),
  commissionRate: numeric("commission_rate", { precision: 5, scale: 4, mode: "number" }).notNull(),
  commissionAmount: money("commission_amount").notNull(),
  approval: itemApproval("approval").notNull(),
  legacyId: text("legacy_id").unique(),
});

export const reservationStatus = pgEnum("reservation_status", [
  "held",
  "confirmed",
  "blocked", // maintenance / manual block, no booking
  "released",
]);

/**
 * Time a resource is taken, buffer already included in blocked_from/blocked_to.
 * `exclusive` rows (single-unit resources) are protected by a DB exclusion constraint
 * (custom migration). Pooled resources must lock their `resources` row FOR UPDATE and
 * recheck with peakUsage() inside the booking transaction.
 */
export const reservations = pgTable("reservations", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id").references(() => bookings.id),
  resourceId: text("resource_id")
    .notNull()
    .references(() => resources.id),
  qty: integer("qty").notNull().default(1),
  blockedFrom: timestamp("blocked_from", { withTimezone: true }).notNull(),
  blockedTo: timestamp("blocked_to", { withTimezone: true }).notNull(),
  exclusive: boolean("exclusive").notNull(),
  status: reservationStatus("status").notNull(),
  note: text("note"),
  createdAt: created(),
});

export const draftStatus = pgEnum("draft_status", ["pending", "approved", "rejected"]);

/** A vendor's proposed edit (never price/unit — enforced in vendor.server.ts, not just here). */
export const listingDrafts = pgTable("listing_drafts", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: text("listing_id").references(() => listings.id),
  vendorId: text("vendor_id")
    .notNull()
    .references(() => vendors.id),
  proposedFields: jsonb("proposed_fields").$type<Record<string, unknown>>().notNull(),
  status: draftStatus("status").notNull().default("pending"),
  note: text("note"),
  createdAt: created(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by").references(() => users.id),
});

/** Crew check-in state for a booking; the token flow persists ticks instead of in-memory only. */
export const crewCheckins = pgTable("crew_checkins", {
  bookingId: uuid("booking_id")
    .primaryKey()
    .references(() => bookings.id),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }),
  departedAt: timestamp("departed_at", { withTimezone: true }),
  checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
  /** Event-day tasks (src/lib/event-tasks.ts): task -> who ticked it and when. */
  tasks: jsonb("tasks").$type<TaskTicks>().notNull().default({}),
});

export const maintenanceSeverity = pgEnum("maintenance_severity", [
  "note",
  "needs_service",
  "damaged",
]);
export const maintenanceReportedVia = pgEnum("maintenance_reported_via", ["crew", "admin"]);

/** needs_service/damaged logs also flip resources.active = false until resolved. */
export const maintenanceLogs = pgTable("maintenance_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  resourceId: text("resource_id")
    .notNull()
    .references(() => resources.id),
  reportedVia: maintenanceReportedVia("reported_via").notNull(),
  severity: maintenanceSeverity("severity").notNull(),
  description: text("description").notNull().default(""),
  reportedAt: created(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: text("resolved_by").references(() => users.id),
  /** Inspection note written when a blocking flag is released back into service. */
  releaseNote: text("release_note"),
});

// ---- Holiday store (Track B). Separate from bookings: stock and deadlines, not calendars.

export const storeOrderStatus = pgEnum("store_order_status", [
  "quote_requested", // personalized: team confirms supplier, price and deadline
  "quoted", // waiting for the customer to approve price, deadline and proof
  "awaiting_payment",
  "paid",
  "in_production",
  "ready",
  "fulfilled",
  "cancelled",
]);
export const fulfilment = pgEnum("fulfilment", ["shipping", "pickup", "event_delivery"]);

export const storeOrders = pgTable("store_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id),
  status: storeOrderStatus("status").notNull(),
  fulfilment: fulfilment("fulfilment").notNull(),
  shippingAddress: text("shipping_address"),
  /** event_delivery: rides with this rental booking's crew, so it must be ready before it. */
  bookingId: uuid("booking_id").references(() => bookings.id),
  promisedBy: timestamp("promised_by", { withTimezone: true }),
  proofUrl: text("proof_url"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  holdExpiresAt: timestamp("hold_expires_at", { withTimezone: true }),
  subtotal: money("subtotal").notNull().default(0),
  shipping: money("shipping").notNull().default(0),
  tax: money("tax").notNull().default(0),
  total: money("total").notNull().default(0),
  amountPaid: money("amount_paid").notNull().default(0),
  stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
  /** §16 campaign attribution: utm_source/medium/campaign captured client-side at checkout. */
  source: jsonb("source").$type<Record<string, string>>(),
  createdAt: created(),
});

export const storeOrderItems = pgTable("store_order_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => storeOrders.id),
  listingId: text("listing_id")
    .notNull()
    .references(() => listings.id),
  qty: integer("qty").notNull(),
  /** Personalized: what the customer asked for (name, age, colours...). */
  request: text("request"),
  unitPrice: money("unit_price").notNull(),
  lineTotal: money("line_total").notNull(),
});

// ---- Outbox (§13). The backend records each message once here; one sender (email or
// HighLevel, once chosen) delivers it, so the CRM, site and Stripe never double-send.

export const messageStatus = pgEnum("message_status", ["scheduled", "sent", "failed", "cancelled"]);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").notNull(), // e.g. booking_cancelled, quote_followup
  /** Customer email, or "team" for internal alerts. */
  to: text("to").notNull(),
  bookingId: uuid("booking_id").references(() => bookings.id),
  storeOrderId: uuid("store_order_id").references(() => storeOrders.id),
  /** Enquiry messages (acknowledgement, staff notice) hang off the one lead record. */
  leadId: uuid("lead_id").references(() => leads.id),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
  /** Set for event reminders: sendAt = event start + this, so rescheduling moves them. */
  eventOffsetMinutes: integer("event_offset_minutes"),
  status: messageStatus("status").notNull().default("scheduled"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  /** Same key twice = one message (retries, double clicks, replayed webhooks). */
  dedupeKey: text("dedupe_key").notNull().unique(),
  createdAt: created(),
});

// ---- Secure links (§15): customers and crew open a booking/order without an account.
// Only the SHA-256 of the token is stored, so a DB leak doesn't leak working links.

export const linkAudience = pgEnum("link_audience", ["customer", "crew"]);

export const accessLinks = pgTable(
  "access_links",
  {
    tokenHash: text("token_hash").primaryKey(),
    audience: linkAudience("audience").notNull(),
    bookingId: uuid("booking_id").references(() => bookings.id),
    storeOrderId: uuid("store_order_id").references(() => storeOrders.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    check("access_links_one_target", sql`num_nonnulls(${t.bookingId}, ${t.storeOrderId}) = 1`),
    check("access_links_crew_booking", sql`${t.audience} <> 'crew' or ${t.bookingId} is not null`),
  ],
);

// ---- Staff sign-in (Better Auth, self-hosted). Columns follow Better Auth's core schema.
// Customers and crew don't log in at launch: they use the secure links above.

export const userRole = pgEnum("user_role", ["customer", "vendor", "admin", "super_admin"]);

const stamps = () => ({
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRole("role").notNull().default("customer"),
  vendorId: text("vendor_id").references(() => vendors.id),
  ...stamps(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...stamps(),
  },
  (t) => [index("sessions_user_id").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...stamps(),
  },
  (t) => [index("accounts_user_id").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...stamps(),
  },
  (t) => [index("verifications_identifier").on(t.identifier)],
);

/** §15 change history: one row per staff edit, only the fields that changed. */
export const staffEdits = pgTable(
  "staff_edits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    staffId: text("staff_id")
      .notNull()
      .references(() => users.id),
    entity: text("entity").notNull(), // "listing" | "dispatch_profile"
    entityId: text("entity_id").notNull(),
    before: jsonb("before").$type<Record<string, unknown>>().notNull(),
    after: jsonb("after").$type<Record<string, unknown>>().notNull(),
    createdAt: created(),
  },
  (t) => [index("staff_edits_entity").on(t.entity, t.entityId)],
);

// People who clicked the unsubscribe link in a follow-up email (Ismail v2.8.1 parity).
// Only marketing-type messages are suppressed; booking/service messages still go out.
export const unsubscribes = pgTable("unsubscribes", {
  email: text("email").primaryKey(), // stored lower-case
  createdAt: created(),
});

/** Staff to-do list: one line per task, owner is free text (a staff name), due is a day. */
export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  owner: text("owner").notNull().default(""),
  dueOn: date("due_on"),
  doneAt: timestamp("done_at", { withTimezone: true }),
  doneBy: text("done_by").references(() => users.id),
  createdAt: created(),
});
