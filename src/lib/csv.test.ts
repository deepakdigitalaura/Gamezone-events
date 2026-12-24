import { expect, it } from "vitest";
import { toCsv } from "./csv";

it("quotes commas, quotes and newlines", () => {
  expect(toCsv([["a", 'say "hi"', "x,y", null, 5, "l1\nl2"]])).toBe(
    'a,"say ""hi""","x,y",,5,"l1\nl2"',
  );
});
