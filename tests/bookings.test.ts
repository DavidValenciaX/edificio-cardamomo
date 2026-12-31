import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeRoom } from "../src/data.ts";
import { BookingRejectedError, getOccupiedDates, parseBookingRequest, planBooking } from "../src/lib/bookings.ts";

const today = "2027-01-10";
const body = {
  bookingId: "res-ABCD1234",
  roomId: "room-101",
  checkIn: "2027-01-10",
  checkOut: "2027-01-12",
  guestCount: 2,
  guestContact: { fullName: " Ana Prueba ", phone: "3000000000", identification: "12345" },
  expectedTotalPrice: 260000,
};
const room = normalizeRoom({
  name: "Apartamento 101",
  capacity: 2,
  pricing: { baseOccupancy: 1, basePricePerNight: 100000, extraGuestPricePerNight: 30000 },
}, "room-101");

const rejectsWith = (code: string) => (error: unknown) => (
  error instanceof BookingRejectedError && error.code === code
);

test("accepts a valid booking request and trims the contact", () => {
  assert.equal(parseBookingRequest(body, today).guestContact.fullName, "Ana Prueba");
});

test("rejects malformed booking requests", () => {
  const invalidBodies: unknown[] = [
    undefined,
    { ...body, bookingId: "../users/x" },
    { ...body, roomId: "a/b" },
    { ...body, checkIn: "2027-01-09" },
    { ...body, checkOut: body.checkIn },
    { ...body, checkIn: "2027-01-12", checkOut: "2027-01-10" },
    { ...body, checkOut: "2027-02-31" },
    { ...body, checkOut: "9999-12-31" },
    { ...body, guestCount: 0 },
    { ...body, guestCount: 1.5 },
    { ...body, guestCount: "2" },
    { ...body, expectedTotalPrice: undefined },
    { ...body, guestContact: { ...body.guestContact, phone: "123" } },
    { ...body, guestContact: null },
  ];
  for (const invalidBody of invalidBodies) {
    assert.throws(() => parseBookingRequest(invalidBody, today), rejectsWith("INVALID_REQUEST"));
  }
});

test("prices the booking from the room and blocks only its nights", () => {
  const plan = planBooking(room, ["2027-01-12"], parseBookingRequest(body, today));
  assert.deepEqual(plan, {
    nightlyPriceApplied: 130000,
    totalPrice: 260000,
    nextBlockedDates: ["2027-01-10", "2027-01-11", "2027-01-12"],
  });
});

test("rejects a total that does not match the current price", () => {
  const request = parseBookingRequest({ ...body, expectedTotalPrice: 1 }, today);
  assert.throws(() => planBooking(room, [], request), rejectsWith("PRICE_CHANGED"));
});

test("rejects bookings over capacity or without a configured price", () => {
  const request = parseBookingRequest({ ...body, guestCount: 3 }, today);
  assert.throws(() => planBooking(room, [], request), rejectsWith("CAPACITY_EXCEEDED"));
  const unpricedRoom = normalizeRoom({ capacity: 2 }, "room-101");
  assert.throws(() => planBooking(unpricedRoom, [], parseBookingRequest(body, today)), rejectsWith("ROOM_WITHOUT_PRICE"));
});

test("detects a confirmed booking missing from the public projection", () => {
  const occupied = getOccupiedDates([], [{ checkIn: "2027-01-11", checkOut: "2027-01-13" }]);
  assert.deepEqual(occupied, ["2027-01-11", "2027-01-12"]);
  assert.throws(() => planBooking(room, occupied, parseBookingRequest(body, today)), rejectsWith("DATES_UNAVAILABLE"));
});
