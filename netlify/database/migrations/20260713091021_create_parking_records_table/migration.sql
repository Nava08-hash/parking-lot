CREATE TABLE "parking_records" (
	"id" serial PRIMARY KEY,
	"vehicle_number" text NOT NULL,
	"vehicle_type" text NOT NULL,
	"slot_number" integer NOT NULL,
	"is_vip" boolean DEFAULT false NOT NULL,
	"entry_time" timestamp with time zone DEFAULT now() NOT NULL,
	"exit_time" timestamp with time zone,
	"parking_fee" real DEFAULT 0 NOT NULL
);
