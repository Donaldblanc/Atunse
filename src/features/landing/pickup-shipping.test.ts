import { describe, expect, it } from "vitest";
import { pickupShippingRows } from "./pickup-shipping";

const ALL_ON = { allowLocalMeetup: true, allowLocalDropOff: true, allowMailIn: true };

describe("pickupShippingRows", () => {
  it("lists every method with the fees from handoff-fees", () => {
    expect(pickupShippingRows(ALL_ON).map((row) => [row.label.split(" (")[0], row.fee, row.atThreshold])).toEqual([
      ["Queens / Brooklyn", "$10", "Free"],
      ["Manhattan / Bronx / Staten Island", "$15", "Free"],
      ["Outside NYC", "$25", "Full fee"],
      ["Local Meetup", "Free", "\u2014"],
      ["Mail-In return shipping", "$15", "Free"],
    ]);
  });

  it("hides rows for methods switched off", () => {
    expect(pickupShippingRows({ ...ALL_ON, allowLocalDropOff: false, allowMailIn: false }).map((row) => row.fee)).toEqual(["Free"]);
    expect(pickupShippingRows({ allowLocalMeetup: false, allowLocalDropOff: false, allowMailIn: false })).toEqual([]);
  });
});
