import { describe, expect, test } from "vitest";
import { getSoundType, getSoundTypes } from "../sound";

describe("getSoundType", () => {
    test("plays castle sounds before move variants", () => {
        expect(getSoundType(false, false, true)).toBe("Castles");
    });

    test("plays check sounds for checks", () => {
        expect(getSoundType(false, true)).toBe("Check");
    });

    test("plays checkmate sounds before check and move variants", () => {
        expect(getSoundType(true, true, true, true)).toBe("Checkmate");
    });

    test("plays checkmate sound for checkmate", () => {
        expect(getSoundType(false, true, false, true)).toBe("Checkmate");
    });

    test("plays capture sounds for captures", () => {
        expect(getSoundType(true, false)).toBe("Capture");
    });

    test("plays move sounds for ordinary moves", () => {
        expect(getSoundType(false, false)).toBe("Move");
    });
});

describe("getSoundTypes", () => {
    test("falls back from checkmate through check to move", () => {
        expect(getSoundTypes("Checkmate")).toEqual(["Checkmate", "Check", "Move"]);
    });

    test("falls back from check and castling to move", () => {
        expect(getSoundTypes("Check")).toEqual(["Check", "Move"]);
        expect(getSoundTypes("Castles")).toEqual(["Castles", "Move"]);
    });

    test("does not add fallbacks for captures or ordinary moves", () => {
        expect(getSoundTypes("Capture")).toEqual(["Capture"]);
        expect(getSoundTypes("Move")).toEqual(["Move"]);
    });
});
