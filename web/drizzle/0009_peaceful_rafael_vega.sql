CREATE TABLE "points_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"default_rate" numeric(9, 4) DEFAULT '2.3' NOT NULL,
	"bank_balance" integer,
	"bank_balance_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "points_merchant_rates" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_id" integer NOT NULL,
	"merchant" text NOT NULL,
	"rate" numeric(9, 4) NOT NULL,
	CONSTRAINT "points_merchant_rates_account_id_merchant_unique" UNIQUE("account_id","merchant")
);
--> statement-breakpoint
CREATE TABLE "points_transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_id" integer NOT NULL,
	"occurred_on" date NOT NULL,
	"merchant" text NOT NULL,
	"category" text,
	"amount_cents" bigint NOT NULL,
	"points" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "points_merchant_rates" ADD CONSTRAINT "points_merchant_rates_account_id_points_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."points_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "points_transactions" ADD CONSTRAINT "points_transactions_account_id_points_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."points_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "points_transactions_account_day" ON "points_transactions" USING btree ("account_id","occurred_on");