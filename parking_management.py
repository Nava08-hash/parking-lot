from __future__ import annotations

import heapq
from datetime import datetime
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ParkingRecord:
    ticket_id: int
    vehicle_number: str
    vehicle_type: str
    slot_number: int
    entry_time: datetime
    exit_time: Optional[datetime] = None
    parking_fee: float = 0.0
    vip: bool = False


class HistoryNode:
    def __init__(self, record: ParkingRecord, next_node: Optional["HistoryNode"] = None) -> None:
        self.record = record
        self.next = next_node


class ParkingManagementSystem:
    def __init__(self, total_slots: int = 20, rows: int = 4, cols: int = 5) -> None:
        self.total_slots = total_slots
        self.rows = rows
        self.cols = cols
        self.available_slots = list(range(1, total_slots + 1))
        heapq.heapify(self.available_slots)

        self.layout = [[None for _ in range(cols)] for _ in range(rows)]
        self.slot_positions = {}
        for row in range(rows):
            for col in range(cols):
                slot_number = row * cols + col + 1
                self.slot_positions[slot_number] = (row, col)

        self.vehicle_records: dict[str, ParkingRecord] = {}
        self.ticket_records: dict[int, ParkingRecord] = {}
        self.active_records: dict[str, ParkingRecord] = {}
        self.recently_parked: list[str] = []
        self.history_head: Optional[HistoryNode] = None
        self.history_tail: Optional[HistoryNode] = None
        self.ticket_counter = 1000
        self.daily_revenue = 0.0
        self.total_vehicles_parked = 0

    def _get_fee(self, vehicle_type: str, duration_hours: float) -> float:
        rates = {"Bike": 20, "Car": 40, "Truck": 60}
        return round(rates.get(vehicle_type, 30) * duration_hours, 2)

    def _allocate_slot(self, vip: bool = False) -> Optional[int]:
        if not self.available_slots:
            return None
        if vip:
            return heapq.heappop(self.available_slots)
        return heapq.heappop(self.available_slots)

    def _mark_layout(self, slot_number: int, vehicle_number: str) -> None:
        row, col = self.slot_positions[slot_number]
        self.layout[row][col] = vehicle_number

    def _free_layout(self, slot_number: int) -> None:
        row, col = self.slot_positions[slot_number]
        self.layout[row][col] = None

    def park_vehicle(self, vehicle_number: str, vehicle_type: str, vip: bool = False) -> dict:
        if vehicle_number in self.active_records:
            raise ValueError("Vehicle is already parked.")
        slot_number = self._allocate_slot(vip=vip)
        if slot_number is None:
            raise OverflowError("Parking is full.")

        self.ticket_counter += 1
        ticket_id = self.ticket_counter
        entry_time = datetime.now()
        record = ParkingRecord(
            ticket_id=ticket_id,
            vehicle_number=vehicle_number,
            vehicle_type=vehicle_type,
            slot_number=slot_number,
            entry_time=entry_time,
            vip=vip,
        )

        self.vehicle_records[vehicle_number] = record
        self.ticket_records[ticket_id] = record
        self.active_records[vehicle_number] = record
        self.recently_parked.append(vehicle_number)
        self._mark_layout(slot_number, vehicle_number)
        self.total_vehicles_parked += 1

        self._append_history(record)
        return {
            "ticket_id": ticket_id,
            "vehicle_number": vehicle_number,
            "slot_number": slot_number,
            "entry_time": entry_time.strftime("%Y-%m-%d %H:%M:%S"),
            "vehicle_type": vehicle_type,
            "vip": vip,
        }

    def remove_vehicle(self, ticket_or_vehicle: str | int) -> dict:
        if isinstance(ticket_or_vehicle, int):
            record = self.ticket_records.get(ticket_or_vehicle)
        else:
            record = self.vehicle_records.get(ticket_or_vehicle)

        if record is None or record.vehicle_number not in self.active_records:
            raise KeyError("Vehicle is not currently parked.")

        exit_time = datetime.now()
        duration_hours = max((exit_time - record.entry_time).total_seconds() / 3600, 0.25)
        fee = self._get_fee(record.vehicle_type, duration_hours)

        record.exit_time = exit_time
        record.parking_fee = fee
        self.daily_revenue += fee
        self._free_layout(record.slot_number)
        self.available_slots.append(record.slot_number)
        heapq.heapify(self.available_slots)
        self._append_history(record)
        self.active_records.pop(record.vehicle_number, None)

        return {
            "ticket_id": record.ticket_id,
            "vehicle_number": record.vehicle_number,
            "slot_number": record.slot_number,
            "duration_hours": round(duration_hours, 2),
            "parking_fee": fee,
            "exit_time": exit_time.strftime("%Y-%m-%d %H:%M:%S"),
        }

    def search_vehicle(self, query: str | int) -> Optional[dict]:
        if isinstance(query, int):
            record = self.ticket_records.get(query)
        else:
            record = self.vehicle_records.get(query)

        if record is None:
            return None

        return {
            "ticket_id": record.ticket_id,
            "vehicle_number": record.vehicle_number,
            "vehicle_type": record.vehicle_type,
            "slot_number": record.slot_number,
            "entry_time": record.entry_time.strftime("%Y-%m-%d %H:%M:%S"),
            "exit_time": record.exit_time.strftime("%Y-%m-%d %H:%M:%S") if record.exit_time else None,
            "parking_fee": record.parking_fee,
            "active": record.vehicle_number in self.active_records,
        }

    def display_status(self) -> dict:
        occupied = len(self.active_records)
        empty = self.total_slots - occupied
        return {
            "total_slots": self.total_slots,
            "occupied_slots": occupied,
            "empty_slots": empty,
            "available_slots": sorted(self.available_slots),
            "layout": self.layout,
        }

    def _append_history(self, record: ParkingRecord) -> None:
        node = HistoryNode(record)
        if self.history_tail is None:
            self.history_head = node
            self.history_tail = node
        else:
            self.history_tail.next = node
            self.history_tail = node

    def show_history(self) -> list[dict]:
        history = []
        current = self.history_head
        while current is not None:
            record = current.record
            history.append(
                {
                    "ticket_id": record.ticket_id,
                    "vehicle_number": record.vehicle_number,
                    "slot_number": record.slot_number,
                    "entry_time": record.entry_time.strftime("%Y-%m-%d %H:%M:%S"),
                    "exit_time": record.exit_time.strftime("%Y-%m-%d %H:%M:%S") if record.exit_time else None,
                    "fee_paid": record.parking_fee,
                }
            )
            current = current.next
        return history

    def generate_report(self) -> dict:
        occupied = len(self.active_records)
        occupancy_percentage = round((occupied / self.total_slots) * 100, 2) if self.total_slots else 0.0
        return {
            "daily_revenue": round(self.daily_revenue, 2),
            "total_vehicles_parked": self.total_vehicles_parked,
            "occupied_slots": occupied,
            "occupancy_percentage": occupancy_percentage,
            "recently_parked": list(self.recently_parked[-5:]),
        }


def main() -> None:
    parking_system = ParkingManagementSystem(total_slots=10, rows=2, cols=5)
    print("Parking Management System")
    print("1. Park Vehicle")
    print("2. Remove Vehicle")
    print("3. Search Vehicle")
    print("4. Display Status")
    print("5. Show History")
    print("6. Generate Report")
    print("7. Exit")

    while True:
        choice = input("\nSelect an option: ").strip()
        if choice == "1":
            vehicle_number = input("Enter vehicle number: ").strip()
            vehicle_type = input("Enter vehicle type (Bike/Car/Truck): ").strip().capitalize()
            vip = input("VIP vehicle? (y/n): ").strip().lower() == "y"
            try:
                result = parking_system.park_vehicle(vehicle_number, vehicle_type, vip=vip)
                print("Vehicle parked successfully:", result)
            except Exception as exc:
                print("Error:", exc)
        elif choice == "2":
            identifier = input("Enter ticket number or vehicle number: ").strip()
            try:
                if identifier.isdigit():
                    result = parking_system.remove_vehicle(int(identifier))
                else:
                    result = parking_system.remove_vehicle(identifier)
                print("Vehicle removed successfully:", result)
            except Exception as exc:
                print("Error:", exc)
        elif choice == "3":
            query = input("Enter vehicle number or ticket number: ").strip()
            try:
                result = parking_system.search_vehicle(int(query) if query.isdigit() else query)
                print(result)
            except Exception as exc:
                print("Error:", exc)
        elif choice == "4":
            print(parking_system.display_status())
        elif choice == "5":
            print(parking_system.show_history())
        elif choice == "6":
            print(parking_system.generate_report())
        elif choice == "7":
            print("Exiting parking system.")
            break
        else:
            print("Invalid option. Please try again.")


if __name__ == "__main__":
    main()
