import type {
  AnalyzeSubmissionResponse,
  ApiErrorData,
  AvatarUploadResponse,
  ConfirmSubmissionRequest,
  ConfirmSubmissionResponse,
  CraveDishResponse,
  CropBox,
  HealthResponse,
  LeaderboardResponse,
  LeaderboardScope,
  MealSlot,
  PatchUserRequest,
  PatchUserResponse,
  QuickEditDishRequest,
  QuickEditDishResponse,
  SetCanonicalRequest,
  SetCanonicalResponse,
  SubmissionsListResponse,
  UserDTO,
  UserMeResponse,
  WeekKey,
  WeekMenuResponse,
} from "../types";

export const TOKEN_STORAGE_KEY = "canteen_user_token";

export class ApiClientError extends Error {
  status: number;
  code?: string;
  existingSubmissionId?: string;
  fieldErrors?: Array<{ field: string; message: string }>;
  raw?: unknown;

  constructor(data: ApiErrorData) {
    super(data.message);
    this.name = "ApiClientError";
    this.status = data.status;
    this.code = data.code;
    this.existingSubmissionId = data.existingSubmissionId;
    this.fieldErrors = data.fieldErrors;
    this.raw = data.raw;
  }
}

export function getStoredUserToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredUserToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage quota errors
  }
}

function generateLocalToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function ensureUserToken(): string {
  const existing = getStoredUserToken();
  if (existing && existing.trim().length > 0) {
    return existing;
  }
  const fresh = generateLocalToken();
  setStoredUserToken(fresh);
  return fresh;
}

function statusFallbackMessage(status: number): string {
  switch (status) {
    case 400:
      return "请求参数有误，请检查后重试";
    case 404:
      return "请求的菜单或记录不存在";
    case 409:
      return "该照片已上传过，无需重复上传";
    case 413:
      return "图片文件过大，请压缩后重试";
    case 415:
      return "不支持的图片格式，请上传 JPG/PNG/WebP";
    case 422:
      return "提交数据格式有误，请检查输入";
    default:
      return status >= 500 ? "服务暂时繁忙，请稍后重试" : "请求失败，请稍后重试";
  }
}

function parseErrorPayload(status: number, body: unknown): ApiErrorData {
  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    const nestedDetail =
      rec.detail && typeof rec.detail === "object" && !Array.isArray(rec.detail)
        ? (rec.detail as Record<string, unknown>)
        : null;

    const code =
      typeof rec.code === "string"
        ? rec.code
        : nestedDetail && typeof nestedDetail.code === "string"
          ? nestedDetail.code
          : undefined;

    const existingSubmissionId =
      typeof rec.existingSubmissionId === "string"
        ? rec.existingSubmissionId
        : nestedDetail && typeof nestedDetail.existingSubmissionId === "string"
          ? nestedDetail.existingSubmissionId
          : undefined;

    if (typeof rec.detail === "string" && rec.detail.trim().length > 0) {
      return { status, message: rec.detail, code, existingSubmissionId, raw: body };
    }

    if (Array.isArray(rec.detail)) {
      const fieldErrors: Array<{ field: string; message: string }> = [];
      const msgs: string[] = [];
      for (const item of rec.detail) {
        if (item && typeof item === "object") {
          const entry = item as Record<string, unknown>;
          const loc = Array.isArray(entry.loc) ? entry.loc.map(String).join(".") : "";
          const msg = typeof entry.msg === "string" ? entry.msg : "字段格式有误";
          fieldErrors.push({ field: loc, message: msg });
          msgs.push(msg);
        }
      }
      return {
        status,
        message: msgs.length > 0 ? msgs.join("；") : statusFallbackMessage(status),
        code: code ?? "VALIDATION_ERROR",
        existingSubmissionId,
        fieldErrors,
        raw: body,
      };
    }

    if (nestedDetail) {
      const nestedMsg =
        typeof nestedDetail.detail === "string"
          ? nestedDetail.detail
          : typeof nestedDetail.message === "string"
            ? nestedDetail.message
            : statusFallbackMessage(status);
      return {
        status,
        message: nestedMsg,
        code,
        existingSubmissionId,
        raw: body,
      };
    }

    if (typeof rec.message === "string" && rec.message.trim().length > 0) {
      return {
        status,
        message: rec.message,
        code,
        existingSubmissionId,
        raw: body,
      };
    }
  }

  return {
    status,
    message: statusFallbackMessage(status),
    raw: body,
  };
}

function buildHeaders(extra?: HeadersInit, attachJson = false): Headers {
  const headers = new Headers(extra);
  const token = getStoredUserToken();
  if (token) {
    headers.set("X-User-Token", token);
  }
  if (attachJson && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return headers;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") ?? "";
  let body: unknown = null;
  try {
    if (contentType.includes("application/json")) {
      body = await res.json();
    } else {
      const text = await res.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = { message: text };
        }
      }
    }
  } catch {
    body = null;
  }

  if (!res.ok) {
    throw new ApiClientError(parseErrorPayload(res.status, body));
  }
  return body as T;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const hasBody = options.body !== undefined;
  const headers = buildHeaders(options.headers, hasBody);
  try {
    const res = await fetch(url, { ...options, headers });
    return await parseResponse<T>(res);
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    throw new ApiClientError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "网络连接失败，请检查网络后重试",
      raw: err,
    });
  }
}

async function requestFormData<T>(
  url: string,
  formData: FormData
): Promise<T> {
  const headers = buildHeaders(undefined, false);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: formData,
    });
    return await parseResponse<T>(res);
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    throw new ApiClientError({
      status: 0,
      code: "NETWORK_ERROR",
      message: "网络连接失败，请检查网络后重试",
      raw: err,
    });
  }
}

function unwrapUser(res: PatchUserResponse | UserDTO): UserDTO {
  if ("user" in res && res.user) {
    return res.user;
  }
  return res as UserDTO;
}

export const apiClient = {
  async getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/api/health", { method: "GET" });
  },

  async initMe(): Promise<UserMeResponse> {
    ensureUserToken();
    const res = await requestJson<UserMeResponse>("/api/users/me", {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (res.clientToken) {
      setStoredUserToken(res.clientToken);
    }
    return res;
  },

  async patchMe(payload: PatchUserRequest): Promise<PatchUserResponse> {
    ensureUserToken();
    const res = await requestJson<PatchUserResponse | UserDTO>("/api/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return { user: unwrapUser(res) };
  },

  async uploadAvatar(file: File, cropBox?: CropBox): Promise<AvatarUploadResponse> {
    ensureUserToken();
    const formData = new FormData();
    formData.append("file", file);
    if (cropBox) {
      formData.append("cropBox", JSON.stringify(cropBox));
    }
    const res = await requestFormData<AvatarUploadResponse | UserDTO>(
      "/api/users/me/avatar",
      formData
    );
    return { user: unwrapUser(res) };
  },

  async getWeekMenu(weekKey?: WeekKey): Promise<WeekMenuResponse> {
    const query = weekKey ? `?weekKey=${encodeURIComponent(weekKey)}` : "";
    return requestJson<WeekMenuResponse>(`/api/menus/week${query}`, {
      method: "GET",
    });
  },

  async getDemoMenu(): Promise<WeekMenuResponse> {
    return requestJson<WeekMenuResponse>("/api/menus/demo", {
      method: "GET",
    });
  },

  async getSlotSubmissions(
    weekKey: WeekKey,
    mealSlot: MealSlot
  ): Promise<SubmissionsListResponse> {
    return requestJson<SubmissionsListResponse>(
      `/api/menus/${encodeURIComponent(weekKey)}/${encodeURIComponent(mealSlot)}/submissions`,
      { method: "GET" }
    );
  },

  async analyzeSubmission(params: {
    file: File;
    mealSlot: MealSlot;
    weekKey?: WeekKey;
    cropBox?: CropBox;
  }): Promise<AnalyzeSubmissionResponse> {
    ensureUserToken();
    const formData = new FormData();
    formData.append("file", params.file);
    formData.append("mealSlot", params.mealSlot);
    if (params.weekKey) {
      formData.append("weekKey", params.weekKey);
    }
    if (params.cropBox) {
      formData.append("cropBox", JSON.stringify(params.cropBox));
    }
    return requestFormData<AnalyzeSubmissionResponse>(
      "/api/submissions/analyze",
      formData
    );
  },

  async confirmSubmission(
    draftId: string,
    payload: ConfirmSubmissionRequest
  ): Promise<ConfirmSubmissionResponse> {
    ensureUserToken();
    return requestJson<ConfirmSubmissionResponse>(
      `/api/submissions/${encodeURIComponent(draftId)}/confirm`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async setCanonicalSubmission(
    weekKey: WeekKey,
    mealSlot: MealSlot,
    submissionId: string,
    payload: SetCanonicalRequest
  ): Promise<SetCanonicalResponse> {
    ensureUserToken();
    return requestJson<SetCanonicalResponse>(
      `/api/menus/${encodeURIComponent(weekKey)}/${encodeURIComponent(mealSlot)}/canonical/${encodeURIComponent(submissionId)}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async toggleDishCrave(dishId: string): Promise<CraveDishResponse> {
    ensureUserToken();
    return requestJson<CraveDishResponse>(
      `/api/dishes/${encodeURIComponent(dishId)}/crave`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  },

  async quickEditDish(
    dishId: string,
    payload: QuickEditDishRequest
  ): Promise<QuickEditDishResponse> {
    ensureUserToken();
    return requestJson<QuickEditDishResponse>(
      `/api/dishes/${encodeURIComponent(dishId)}/quick-edit`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  async getLeaderboard(
    scope: LeaderboardScope,
    weekKey?: WeekKey
  ): Promise<LeaderboardResponse> {
    const params = new URLSearchParams({ scope });
    if (scope === "week" && weekKey) {
      params.set("weekKey", weekKey);
    }
    return requestJson<LeaderboardResponse>(
      `/api/leaderboard?${params.toString()}`,
      { method: "GET" }
    );
  },

  async getSupportSummary(): Promise<{
    totalCheers: number;
    supporterCount: number;
    myCheers: number;
    totalFeedbacks: number;
  }> {
    return requestJson("/api/community/support", { method: "GET" });
  },

  async cheerCoffee(): Promise<{
    totalCheers: number;
    supporterCount: number;
    myCheers: number;
  }> {
    ensureUserToken();
    return requestJson("/api/community/coffee", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  async submitFeedback(content: string, anonymous = true): Promise<{
    id: string;
    totalFeedbacks: number;
    anonymous: boolean;
  }> {
    ensureUserToken();
    return requestJson("/api/community/feedback", {
      method: "POST",
      body: JSON.stringify({ content, anonymous }),
    });
  },

  async listFeedback(): Promise<{
    items: Array<{ id: string; nickname: string; content: string; createdAt: string }>;
  }> {
    return requestJson("/api/community/feedback", { method: "GET" });
  },

  async verifyGateCode(code: string): Promise<{ ok: boolean }> {
    return requestJson("/api/gate/verify", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  },

  async getBroadcast(): Promise<{
    active: boolean;
    isPreview: boolean;
    inScheduledWindow: boolean;
    channel: {
      id: string;
      title: string;
      subtitle: string;
      ctaLabel: string;
      startAt: string;
      endAt: string;
    } | null;
    presetGreetings?: string[];
    totalCheers: number;
    supporterCount: number;
    myCheers: number;
    greetings: Array<{
      id: string;
      nickname: string;
      message: string;
      createdAt: string;
    }>;
  }> {
    return requestJson("/api/community/broadcast", { method: "GET" });
  },

  async cheerBroadcast(channelId: string): Promise<{
    totalCheers: number;
    supporterCount: number;
    myCheers: number;
  }> {
    ensureUserToken();
    return requestJson(
      `/api/community/broadcast/${encodeURIComponent(channelId)}/cheer`,
      { method: "POST", body: JSON.stringify({}) }
    );
  },

  async postBroadcastGreeting(
    channelId: string,
    message: string,
    anonymous = false
  ): Promise<{
    greeting: {
      id: string;
      nickname: string;
      message: string;
      createdAt: string;
    };
  }> {
    ensureUserToken();
    return requestJson(
      `/api/community/broadcast/${encodeURIComponent(channelId)}/greeting`,
      { method: "POST", body: JSON.stringify({ message, anonymous }) }
    );
  },

  async adminOverview(password: string): Promise<{
    channel: {
      id: string;
      title: string;
      subtitle: string;
      ctaLabel: string;
      startAt: string;
      endAt: string;
      isEnabled: boolean;
      isPreview: boolean;
      presetGreetings: string[];
    };
    broadcastCheers: number;
    broadcastSupporters: number;
    coffeeTotal: number;
    coffeeSupporters: number;
    greetings: Array<{ id: string; nickname: string; message: string; createdAt: string }>;
    feedbacks: Array<{ id: string; nickname: string; content: string; createdAt: string }>;
  }> {
    return requestJson("/api/admin/overview", {
      method: "GET",
      headers: { "X-Admin-Password": password },
    });
  },

  async adminUpdateBroadcast(
    password: string,
    payload: {
      id: string;
      title: string;
      subtitle: string;
      ctaLabel: string;
      startAt: string;
      endAt: string;
      isEnabled: boolean;
      isPreview: boolean;
      presetGreetings: string[];
    }
  ): Promise<{ ok: boolean }> {
    return requestJson("/api/admin/broadcast", {
      method: "PUT",
      headers: { "X-Admin-Password": password },
      body: JSON.stringify(payload),
    });
  },

  async adminDeleteGreeting(password: string, id: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/admin/greetings/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "X-Admin-Password": password },
    });
  },

  async adminDeleteFeedback(password: string, id: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/admin/feedback/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { "X-Admin-Password": password },
    });
  },

  async adminAnalytics(
    password: string,
    days = 7
  ): Promise<{
    spanDays: number;
    todayKey: string;
    today: { pv: number; uv: number; shares: number; tipClicks: number };
    avgDailyPv: number;
    avgDailyUv: number;
    days: Array<{
      day: string;
      label: string;
      pv: number;
      uv: number;
      shares: number;
      tipClicks: number;
    }>;
    totals: {
      pv: number;
      uv: number;
      gate8521: number;
      gate5636: number;
      posterOpen: number;
      posterDownload: number;
      tipQrOpen: number;
      coffeeCheers: number;
      uploadAnalyze: number;
      uploadConfirm: number;
      dishCrave: number;
      feedbackSubmit: number;
      broadcastCheer: number;
    };
    mealViews: { breakfast: number; lunch: number; dinner: number };
  }> {
    return requestJson(`/api/admin/analytics?days=${encodeURIComponent(String(days))}`, {
      method: "GET",
      headers: { "X-Admin-Password": password },
    });
  },

  async adminUsers(
    password: string,
    limit = 50
  ): Promise<{
    totalUsers: number;
    users: Array<{
      id: string;
      nickname: string;
      avatarType: string;
      avatarValue: string;
      totalPoints: number;
      views: number;
      shares: number;
      tipClicks: number;
      uploads: number;
      actions: number;
      lastActiveAt: string;
      tags: string[];
    }>;
  }> {
    return requestJson(`/api/admin/users?limit=${encodeURIComponent(String(limit))}`, {
      method: "GET",
      headers: { "X-Admin-Password": password },
    });
  },
};

export type AnalyticsEventName =
  | "page_view"
  | "gate_unlock"
  | "meal_view"
  | "view_style_switch"
  | "poster_open"
  | "poster_download"
  | "tip_qr_open"
  | "coffee_cheer"
  | "upload_analyze"
  | "upload_confirm"
  | "dish_crave"
  | "feedback_submit"
  | "broadcast_cheer";

export function trackEvent(
  event: AnalyticsEventName,
  meta?: Record<string, string | number | boolean | null>
): void {
  try {
    if (typeof window === "undefined" || typeof fetch !== "function") return;
    const token = ensureUserToken();
    void fetch("/api/analytics/track", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-User-Token": token,
      },
      body: JSON.stringify({ event, meta: meta ?? {} }),
      keepalive: true,
    }).catch(() => {
      // Telemetry is best-effort and must never interrupt user actions
    });
  } catch {
    // ignore
  }
}

