CREATE TABLE "churning_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text DEFAULT 'deposit' NOT NULL,
	"occurred_on" date NOT NULL,
	"account" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"rate_percent" numeric(9, 4),
	"earned_cents" bigint NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
