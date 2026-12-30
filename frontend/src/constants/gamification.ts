import type { BadgeCode, MealSlot, PointReasonCode } from "../types";

export interface BadgeDefinition {
  code: BadgeCode;
  name: string;
  rule: string;
  description: string;
  pointTag: string;
  accentTone: "brand" | "gold" | "green";
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  {
    code: "first_upload_hero",
    name: "周一抢鲜官",
    rule: "首发上传",
    description: "抢先首发上传本周某餐段菜单（+50 分）",
    pointTag: "+50",
    accentTone: "brand",
  },
  {
    code: "hd_hunter",
    name: "高清猎手",
    rule: "画质超越 / 极清",
    description: "上传更清晰照片刷新基准（+30）或达成 90+ 极清画质（+10）",
    pointTag: "+30/+10",
    accentTone: "gold",
  },
  {
    code: "dual_verifier",
    name: "双图验证官",
    rule: "比对上传",
    description: "上传有效比对照片参与双图交叉验证（+15 分）",
    pointTag: "+15",
    accentTone: "brand",
  },
  {
    code: "fog_breaker",
    name: "破雾之眼",
    rule: "反光补盲",
    description: "成功补全原图反光或低置信度待核对格子（+8 分/格）",
    pointTag: "+8/格",
    accentTone: "gold",
  },
  {
    code: "eagle_proofreader",
    name: "火眼校对师",
    rule: "纠错新增",
    description: "精准新增或纠错菜品名称或价格（+5 分/条，单表上限 +40）",
    pointTag: "+5/条",
    accentTone: "green",
  },
  {
    code: "canteen_guardian",
    name: "食堂守护者",
    rule: "持续核对",
    description: "持续参与整表交叉核对确认，守护全员餐单准确度（+10 分/日）",
    pointTag: "+10",
    accentTone: "green",
  },
];

export const POINT_RULES: Array<{
  reasonCode: PointReasonCode;
  label: string;
  points: string;
  note: string;
}> = [
  {
    reasonCode: "FIRST_UPLOAD",
    label: "首发抢沙发",
    points: "+50",
    note: "每餐段每周首次上传",
  },
  {
    reasonCode: "CLARITY_UPGRADE",
    label: "画质超越刷新基准",
    points: "+30",
    note: "清晰度超越基准 0.5 分以上",
  },
  {
    reasonCode: "ULTRA_HD_BONUS",
    label: "极清画质奖励",
    points: "+10",
    note: "清晰度评分达到 90 分以上",
  },
  {
    reasonCode: "COMPARE_UPLOAD",
    label: "双图比对上传",
    points: "+15",
    note: "后续有效照片交叉比对",
  },
  {
    reasonCode: "GLARE_FILL",
    label: "反光盲区补全",
    points: "+8/格",
    note: "补全反光或低置信度待核对格",
  },
  {
    reasonCode: "DISH_EDIT",
    label: "菜品新增/纠错",
    points: "+5/条",
    note: "单人单表上限 +40 分，仅改空格不计分",
  },
  {
    reasonCode: "CROSS_VERIFY",
    label: "整表交叉核对",
    points: "+10",
    note: "每人每表每日一次",
  },
];

export interface MealSlotMeta {
  slot: MealSlot;
  shortLabel: string;
  fullLabel: string;
  pricingLabel: string;
}

export const MEAL_SLOT_META: Record<MealSlot, MealSlotMeta> = {
  breakfast: {
    slot: "breakfast",
    shortLabel: "早餐",
    fullLabel: "早餐",
    pricingLabel: "早餐",
  },
  lunch: {
    slot: "lunch",
    shortLabel: "午餐·自助",
    fullLabel: "午餐 · 自助",
    pricingLabel: "自助",
  },
  dinner: {
    slot: "dinner",
    shortLabel: "晚餐·自选",
    fullLabel: "晚餐 · 自选",
    pricingLabel: "按份计价",
  },
};

export const MEAL_SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner"];

export interface SvgAvatarPresetMeta {
  id: string;
  label: string;
  bg: string;
  stroke: string;
}

export const SVG_AVATAR_PRESETS: SvgAvatarPresetMeta[] = [
  { id: "chef-blue", label: "蓝调主厨", bg: "#EFF5FC", stroke: "#1B4F9C" },
  { id: "bowl-ink", label: "墨蓝食碗", bg: "#EDF1F6", stroke: "#0F2942" },
  { id: "chopsticks-gold", label: "香槟箸筷", bg: "#FBF6EC", stroke: "#9A6B2F" },
  { id: "teapot-green", label: "清雅茶壶", bg: "#EDF7F1", stroke: "#157347" },
  { id: "steamer-blue", label: "蒸笼点心", bg: "#EFF5FC", stroke: "#1B4F9C" },
  { id: "wheat-gold", label: "麦穗主食", bg: "#FBF6EC", stroke: "#9A6B2F" },
  { id: "noodle-ink", label: "拉面档口", bg: "#EDF1F6", stroke: "#0F2942" },
  { id: "leaf-green", label: "轻食沙拉", bg: "#EDF7F1", stroke: "#157347" },
  { id: "utensils-slate", label: "餐具组合", bg: "#F1F4F8", stroke: "#334B63" },
  { id: "coffee-gold", label: "晨间咖啡", bg: "#FBF6EC", stroke: "#9A6B2F" },
  { id: "shield-blue", label: "核验官徽", bg: "#EFF5FC", stroke: "#1B4F9C" },
  { id: "compass-ink", label: "寻味罗盘", bg: "#EDF1F6", stroke: "#0F2942" },
];

export interface BadgeColorSwatch {
  id: string;
  label: string;
  bg: string;
  fg: string;
}

export const BADGE_COLOR_SWATCHES: BadgeColorSwatch[] = [
  { id: "finance-blue", label: "金融蓝", bg: "#1B4F9C", fg: "#FFFFFF" },
  { id: "deep-ink", label: "深墨蓝", bg: "#0F2942", fg: "#FFFFFF" },
  { id: "champagne-gold", label: "香槟金", bg: "#9A6B2F", fg: "#FFFFFF" },
  { id: "verify-green", label: "核验绿", bg: "#157347", fg: "#FFFFFF" },
  { id: "slate-gray", label: "石板灰", bg: "#475569", fg: "#FFFFFF" },
  { id: "soft-blue", label: "浅蓝调", bg: "#EFF5FC", fg: "#1B4F9C" },
  { id: "soft-gold", label: "浅金调", bg: "#FBF6EC", fg: "#9A6B2F" },
  { id: "soft-green", label: "浅绿调", bg: "#EDF7F1", fg: "#157347" },
];

export const DEFAULT_CATEGORIES = [
  "热菜",
  "凉菜",
  "小吃",
  "汤粥",
  "主食",
  "铁板烧",
  "麻辣烫",
  "面点",
  "水果",
  "蔬果沙拉",
];
