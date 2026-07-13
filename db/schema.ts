import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const parkingRecords = pgTable("parking_records", {
  id: serial().primaryKey(),
  vehicleNumber: text("vehicle_number").notNull(),
  vehicleType: text("vehicle_type").notNull(),
  slotNumber: integer("slot_number").notNull(),
  isVip: boolean("is_vip").notNull().default(false),
  entryTime: timestamp("entry_time", { withTimezone: true }).notNull().defaultNow(),
  exitTime: timestamp("exit_time", { withTimezone: true }),
  parkingFee: real("parking_fee").notNull().default(0),
});
