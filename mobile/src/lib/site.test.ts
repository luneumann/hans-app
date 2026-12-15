import { describe, expect, it } from "vitest";
import { pageOn } from "./site";

describe("Adresse der Datenschutzerklärung", () => {
  it("hängt die Seite an, mit oder ohne Schrägstrich am Ende", () => {
    expect(pageOn("https://hans.example", "datenschutz")).toBe("https://hans.example/datenschutz");
    expect(pageOn(" https://hans.example/ ", "datenschutz")).toBe("https://hans.example/datenschutz");
  });
  it("ohne gültige Adresse kein Link", () => {
    for (const bad of [undefined, "", "  ", "hans.example", "http://hans.example", "https://"]) expect(pageOn(bad, "datenschutz")).toBeNull();
  });
});
