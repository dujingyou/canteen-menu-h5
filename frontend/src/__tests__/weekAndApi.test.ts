import { describe, expect, it, vi } from "vitest";
import {
  apiClient,
  ApiClientError,
  TOKEN_STORAGE_KEY,
} from "../api/client";
import { parseBadgeAvatarValue, serializeBadgeAvatarValue } from "../utils/avatar";
import { formatPriceYuan } from "../utils/format";
import {
  clampDayToWorkweek,
  dateToIsoWeekKey,
  getCurrentShanghaiWeekInfo,
  parseIsoWeekKey,
  shiftWeekKey,
} from "../utils/week";

describe("ISO Week 53-Week Math & Asia/Shanghai Fallback", () => {
  it("computes 2026-12-24 as 2026-W52 and shifts cleanly across 53-week year boundary", () => {
    expect(dateToIsoWeekKey(2026, 12, 24)).toBe("2026-W52");
    expect(shiftWeekKey("2026-W52", 1)).toBe("2026-W53");
    expect(shiftWeekKey("2026-W53", 1)).toBe("2027-W01");
    expect(shiftWeekKey("2027-W01", -1)).toBe("2026-W53");
    expect(shiftWeekKey("2026-W53", -1)).toBe("2026-W52");
  });

  it("parses Mon-Fri dates accurately for 2026-W52", () => {
    const parsed = parseIsoWeekKey("2026-W52");
    expect(parsed.weekStartDate).toBe("2026-12-21");
    expect(parsed.weekEndDate).toBe("2026-12-25");
    expect(parsed.label).toBe("12/21–12/25");
    expect(parsed.days).toHaveLength(5);
    expect(parsed.days[0].shortLabel).toBe("周一");
    expect(parsed.days[4].shortLabel).toBe("周五");
  });

  it("falls back to Friday (day=5) on weekends in Asia/Shanghai", () => {
    // 2026-12-26T04:00:00Z = 2026-12-26 12:00 Asia/Shanghai (Saturday)
    const info = getCurrentShanghaiWeekInfo(new Date("2026-12-26T04:00:00Z"));
    expect(info.weekKey).toBe("2026-W52");
    expect(info.isoWeekday).toBe(6);
    expect(info.isWeekend).toBe(true);
    expect(info.defaultSelectedDay).toBe(5);
    expect(info.suggestedMealSlot).toBe("lunch");
    expect(clampDayToWorkweek(7)).toBe(5);
  });

  it("formats prices cleanly without trailing .0 and handles null", () => {
    expect(formatPriceYuan(5.0)).toBe("¥5");
    expect(formatPriceYuan(15)).toBe("¥15");
    expect(formatPriceYuan(5.5)).toBe("¥5.5");
    expect(formatPriceYuan(null)).toBeNull();
  });

  it("parses both JSON and pipe-delimited badge avatar values defensively", () => {
    const serialized = serializeBadgeAvatarValue({
      initials: "林",
      bg: "#1B4F9C",
      fg: "#FFFFFF",
    });
    expect(serialized.length).toBeLessThanOrEqual(64);
    expect(parseBadgeAvatarValue(serialized)).toEqual({
      initials: "林",
      bg: "#1B4F9C",
      fg: "#FFFFFF",
    });
    expect(parseBadgeAvatarValue("#0F2942|陈")).toEqual({
      initials: "陈",
      bg: "#0F2942",
      fg: "#FFFFFF",
    });
  });
});

describe("API Client Token Persistence & Defensive Error Normalization", () => {
  it("attaches X-User-Token and persists returned clientToken", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: "u1",
            nickname: "林默",
            avatarType: "preset",
            avatarValue: "chef-blue",
            totalPoints: 0,
            uploadsCount: 0,
            canonicalWins: 0,
            glareFillsCount: 0,
            correctionsCount: 0,
            verificationsCount: 0,
            createdAt: "2026-12-24T00:00:00Z",
            updatedAt: "2026-12-24T00:00:00Z",
          },
          clientToken: "server-token-xyz",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", mockFetch);

    await apiClient.initMe();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe("server-token-xyz");

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get("X-User-Token")).toBeTruthy();
  });

  it("normalizes both top-level and nested FastAPI 409 EXACT_DUPLICATE errors", async () => {
    // 1) Top-level shape
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            detail: "该照片已上传过，无需重复上传",
            code: "EXACT_DUPLICATE",
            existingSubmissionId: "sub-top-1",
          }),
          { status: 409, headers: { "content-type": "application/json" } }
        )
      )
    );

    const file = new File(["img"], "menu.jpg", { type: "image/jpeg" });
    await expect(
      apiClient.analyzeSubmission({ file, mealSlot: "lunch", weekKey: "2026-W52" })
    ).rejects.toMatchObject({
      status: 409,
      code: "EXACT_DUPLICATE",
      existingSubmissionId: "sub-top-1",
    });

    // 2) Nested HTTPException detail shape
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            detail: {
              detail: "重复原图已被拦截",
              code: "EXACT_DUPLICATE",
              existingSubmissionId: "sub-nested-2",
            },
          }),
          { status: 409, headers: { "content-type": "application/json" } }
        )
      )
    );

    try {
      await apiClient.analyzeSubmission({
        file,
        mealSlot: "dinner",
        weekKey: "2026-W52",
        cropBox: { x: 0, y: 0.5, w: 1, h: 0.5 },
      });
      expect.unreachable("should throw");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.code).toBe("EXACT_DUPLICATE");
      expect(apiErr.existingSubmissionId).toBe("sub-nested-2");
      expect(apiErr.message).toBe("重复原图已被拦截");
    }
  });

  it("parses FastAPI 422 array validation details cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            detail: [
              { loc: ["body", "nickname"], msg: "昵称长度须为 2-16 字", type: "value_error" },
            ],
          }),
          { status: 422, headers: { "content-type": "application/json" } }
        )
      )
    );

    await expect(apiClient.patchMe({ nickname: "a" })).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "昵称长度须为 2-16 字",
    });
  });

  it("sends exact multipart FormData fields without manual Content-Type header", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ draftId: "d1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", mockFetch);

    const file = new File(["pixels"], "lunch.png", { type: "image/png" });
    await apiClient.analyzeSubmission({
      file,
      mealSlot: "lunch",
      weekKey: "2026-W52",
      cropBox: { x: 0.02, y: 0.02, w: 0.96, h: 0.5 },
    });

    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/submissions/analyze");
    const headers = new Headers(init.headers);
    expect(headers.has("Content-Type")).toBe(false);
    const body = init.body as FormData;
    expect(body.get("mealSlot")).toBe("lunch");
    expect(body.get("weekKey")).toBe("2026-W52");
    expect(body.get("cropBox")).toBe(
      JSON.stringify({ x: 0.02, y: 0.02, w: 0.96, h: 0.5 })
    );
    expect(body.get("file")).toBeInstanceOf(File);
  });
});
