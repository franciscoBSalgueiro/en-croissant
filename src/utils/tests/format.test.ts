import { expect, test } from "vitest";
import { formatBytes } from "../format";

test("formatBytes shows zero as 0 Bytes", () => {
    expect(formatBytes(0)).toBe("0 Bytes");
    expect(formatBytes(BigInt(0))).toBe("0 Bytes");
});

test("formatBytes moves up a unit when rounding reaches 1024", () => {
    expect(formatBytes(1023)).toBe("1023 Bytes");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1048575)).toBe("1 MB");
    expect(formatBytes(1024 ** 3 - 1)).toBe("1 GB");
    expect(formatBytes(1024 ** 4 - 1)).toBe("1 TB");
    expect(formatBytes(1048064)).toBe("1023.5 KB");
});

test("formatBytes keeps very large sizes in TB", () => {
    expect(formatBytes(1024 ** 5)).toBe("1024 TB");
});
