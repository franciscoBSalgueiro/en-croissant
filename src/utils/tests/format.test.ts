import { describe, expect, it } from "vitest";
import { formatReviewInterval } from "@/components/files/opening";
import { formatDateTime, formatRelativeTime } from "../format";

const now = new Date("2024-03-15T12:00:00Z");
const after = (ms: number) => new Date(now.getTime() + ms);
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

// Intl may use non-breaking spaces between the number and the unit.
const normalize = (value: string) => value.replace(/\s/g, " ");

describe("formatReviewInterval", () => {
    it("formats intervals in English", () => {
        const fmt = (ms: number) => normalize(formatReviewInterval(after(ms), "en-US", now));
        expect(fmt(10 * 1000)).toBe("< 1 min");
        expect(fmt(10 * MIN)).toBe("10 min");
        expect(fmt(5 * HOUR)).toBe("5 hr");
        expect(fmt(3 * DAY)).toBe("3 days");
        expect(fmt(65 * DAY)).toMatch(/2/);
    });

    it("formats intervals in French", () => {
        const fmt = (ms: number) => normalize(formatReviewInterval(after(ms), "fr-FR", now));
        expect(fmt(10 * 1000)).toBe("< 1 min");
        expect(fmt(10 * MIN)).toBe("10 min");
        expect(fmt(5 * HOUR)).toBe("5 h");
        expect(fmt(3 * DAY)).toBe("3 j");
        expect(fmt(65 * DAY)).toMatch(/2/);
    });
});

describe("formatReviewInterval months", () => {
    it("differs between locales", () => {
        const en = normalize(formatReviewInterval(after(65 * DAY), "en-US", now));
        const fr = normalize(formatReviewInterval(after(65 * DAY), "fr-FR", now));
        expect(en).not.toBe(fr);
    });
});

describe("formatRelativeTime", () => {
    const rel = (offsetMs: number, locale = "en-US") =>
        normalize(formatRelativeTime(after(offsetMs), locale, now));

    it("does not produce 60 minutes or 24 hours near boundaries", () => {
        expect(rel(-59 * 1000)).toBe("59 seconds ago");
        expect(rel(-59.6 * 1000)).toBe(rel(-60 * 1000));
        expect(rel(-3599 * 1000)).toBe(rel(-HOUR));
        expect(rel(-86399 * 1000)).toBe(rel(-DAY));
        expect(rel(3599 * 1000)).toBe(rel(HOUR));
        expect(rel(-359 * DAY)).toBe(rel(-365 * DAY));
    });

    it("keeps the upper half of each range in its own unit", () => {
        expect(rel(-45 * 1000)).toBe("45 seconds ago");
        expect(rel(-13 * HOUR)).toBe("13 hours ago");
        expect(rel(-20 * DAY)).toBe("20 days ago");
        expect(rel(-7 * 30 * DAY)).toBe("7 months ago");
        expect(rel(-183 * DAY)).toBe("6 months ago");
    });

    it("is symmetric between past and future", () => {
        for (const ms of [30000, 30500, 90000, 150 * MIN, 36 * HOUR, 45 * DAY, 500 * DAY]) {
            const past = rel(-ms);
            const future = rel(ms);
            expect(past).not.toBe(future);
            expect(past.replace(/\D/g, "")).toBe(future.replace(/\D/g, ""));
        }
    });

    it("returns an empty string for invalid dates", () => {
        expect(formatRelativeTime(new Date(NaN), "en-US", now)).toBe("");
        expect(formatRelativeTime(now, "en-US", new Date(NaN))).toBe("");
    });

    it("formats in English", () => {
        expect(rel(-3 * HOUR)).toBe("3 hours ago");
        expect(rel(-2 * DAY)).toBe("2 days ago");
        expect(rel(-65 * DAY)).toMatch(/2/);
    });

    it("formats in French", () => {
        expect(rel(-3 * HOUR, "fr-FR")).toBe("il y a 3 heures");
        expect(rel(-DAY, "fr-FR")).toBe("hier");
        expect(rel(-65 * DAY, "fr-FR")).toMatch(/2/);
        expect(rel(-65 * DAY, "fr-FR")).not.toBe(rel(-65 * DAY, "en-US"));
    });
});

describe("formatDateTime", () => {
    it("uses the given locale", () => {
        const date = new Date(2024, 2, 5, 14, 30);
        expect(formatDateTime(date, "en-US")).toContain("Mar");
        expect(formatDateTime(date, "fr-FR")).toContain("mars");
    });
});
