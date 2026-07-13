import type { Config } from "@netlify/functions";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { parkingRecords } from "../../db/schema.js";

const TOTAL_SLOTS = 20;
const rates: Record<string, number> = { Bike: 20, Car: 40, Truck: 60 };

function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

function ticketId(id: number) {
  return id + 1000;
}

function serialize(record: typeof parkingRecords.$inferSelect) {
  return {
    ticketId: ticketId(record.id),
    vehicleNumber: record.vehicleNumber,
    vehicleType: record.vehicleType,
    slotNumber: record.slotNumber,
    vip: record.isVip,
    entryTime: record.entryTime,
    exitTime: record.exitTime,
    parkingFee: Number(record.parkingFee),
    active: record.exitTime === null,
  };
}

async function getDashboard(url: URL) {
  const query = url.searchParams.get("q")?.trim();
  if (query) {
    const numericTicket = Number(query);
    const recordId = Number.isInteger(numericTicket) ? numericTicket - 1000 : -1;
    const searchCondition =
      recordId > 0
        ? or(eq(parkingRecords.id, recordId), ilike(parkingRecords.vehicleNumber, query))
        : ilike(parkingRecords.vehicleNumber, query);
    const [record] = await db
      .select()
      .from(parkingRecords)
      .where(searchCondition)
      .orderBy(desc(parkingRecords.entryTime))
      .limit(1);

    return json({ record: record ? serialize(record) : null });
  }

  const [active, history, totals] = await Promise.all([
    db
      .select()
      .from(parkingRecords)
      .where(isNull(parkingRecords.exitTime))
      .orderBy(parkingRecords.slotNumber),
    db.select().from(parkingRecords).orderBy(desc(parkingRecords.entryTime)).limit(30),
    db
      .select({
        totalVehicles: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${parkingRecords.parkingFee}), 0)::float`,
      })
      .from(parkingRecords),
  ]);

  const occupied = new Map(active.map((record) => [record.slotNumber, record]));
  const slots = Array.from({ length: TOTAL_SLOTS }, (_, index) => {
    const slotNumber = index + 1;
    const record = occupied.get(slotNumber);
    return {
      slotNumber,
      occupied: Boolean(record),
      vehicleNumber: record?.vehicleNumber ?? null,
      vehicleType: record?.vehicleType ?? null,
      vip: record?.isVip ?? false,
    };
  });

  return json({
    stats: {
      totalSlots: TOTAL_SLOTS,
      occupiedSlots: active.length,
      availableSlots: TOTAL_SLOTS - active.length,
      occupancy: Math.round((active.length / TOTAL_SLOTS) * 100),
      dailyRevenue: Number(totals[0]?.revenue ?? 0),
      totalVehicles: Number(totals[0]?.totalVehicles ?? 0),
    },
    slots,
    active: active.map(serialize),
    history: history.map(serialize),
  });
}

async function parkVehicle(req: Request) {
  const body = (await req.json()) as {
    vehicleNumber?: string;
    vehicleType?: string;
    vip?: boolean;
  };
  const vehicleNumber = body.vehicleNumber?.trim().toUpperCase();
  const vehicleType = body.vehicleType?.trim();

  if (!vehicleNumber || !vehicleType || !rates[vehicleType]) {
    return json({ error: "Enter a vehicle number and select a valid vehicle type." }, 400);
  }

  const [duplicate] = await db
    .select({ id: parkingRecords.id })
    .from(parkingRecords)
    .where(and(eq(parkingRecords.vehicleNumber, vehicleNumber), isNull(parkingRecords.exitTime)))
    .limit(1);

  if (duplicate) return json({ error: "This vehicle is already parked." }, 409);

  const occupied = await db
    .select({ slotNumber: parkingRecords.slotNumber })
    .from(parkingRecords)
    .where(isNull(parkingRecords.exitTime));
  const occupiedSlots = new Set(occupied.map((item) => item.slotNumber));
  const slotNumber = Array.from({ length: TOTAL_SLOTS }, (_, index) => index + 1).find(
    (slot) => !occupiedSlots.has(slot),
  );

  if (!slotNumber) return json({ error: "Parking is currently full." }, 409);

  const [record] = await db
    .insert(parkingRecords)
    .values({ vehicleNumber, vehicleType, slotNumber, isVip: Boolean(body.vip) })
    .returning();

  return json({ record: serialize(record) }, 201);
}

async function removeVehicle(req: Request) {
  const body = (await req.json()) as { identifier?: string };
  const identifier = body.identifier?.trim().toUpperCase();
  if (!identifier) return json({ error: "Enter a ticket or vehicle number." }, 400);

  const numericTicket = Number(identifier);
  const recordId = Number.isInteger(numericTicket) ? numericTicket - 1000 : -1;
  const identifierCondition =
    recordId > 0
      ? or(eq(parkingRecords.id, recordId), eq(parkingRecords.vehicleNumber, identifier))
      : eq(parkingRecords.vehicleNumber, identifier);
  const [record] = await db
    .select()
    .from(parkingRecords)
    .where(
      and(
        isNull(parkingRecords.exitTime),
        identifierCondition,
      ),
    )
    .limit(1);

  if (!record) return json({ error: "No active parking record was found." }, 404);

  const exitTime = new Date();
  const durationHours = Math.max((exitTime.getTime() - record.entryTime.getTime()) / 3_600_000, 0.25);
  const parkingFee = Math.round(rates[record.vehicleType] * durationHours * 100) / 100;
  const [updated] = await db
    .update(parkingRecords)
    .set({ exitTime, parkingFee })
    .where(eq(parkingRecords.id, record.id))
    .returning();

  return json({ record: serialize(updated), durationHours: Math.round(durationHours * 100) / 100 });
}

export default async (req: Request) => {
  try {
    if (req.method === "GET") return getDashboard(new URL(req.url));
    if (req.method === "POST") return parkVehicle(req);
    if (req.method === "DELETE") return removeVehicle(req);
    return json({ error: "Method not allowed." }, 405);
  } catch (error) {
    console.error("Parking API error", error);
    return json({ error: "The parking service is temporarily unavailable." }, 500);
  }
};

export const config: Config = {
  path: "/api/parking",
};
