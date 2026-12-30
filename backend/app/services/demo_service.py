"""Isolated demo menu payload (never persisted to real SQLite tables, zero points)."""

from __future__ import annotations

from app.db.week_utils import get_week_context, now_utc_iso
from app.schemas import (
    ClarityBreakdown,
    DishItemDTO,
    MenuSlotDTO,
    SubmissionSummaryDTO,
    UploaderBriefDTO,
    WeekMenuResponse,
    WeekSlotsMap,
)

_DEMO_DATA: dict[str, tuple[str, dict[int, list[tuple[str, list[tuple[str, float | None, bool]]]]]]] = {
    "breakfast": (
        "示例 · 员工餐厅早餐食谱",
        {
            1: [("面点", [("鲜肉小笼包", None, False), ("现煎葱油饼", None, False)]), ("汤粥", [("皮蛋瘦肉粥", None, False), ("现磨豆浆", None, False)])],
            2: [("面点", [("酱肉大包", None, False), ("香脆油条", None, False)]), ("汤粥", [("豆腐脑", None, False), ("热鲜奶", None, False)])],
            3: [("面点", [("煎饼果子", None, False), ("红糖发糕", None, False)]), ("汤粥", [("南瓜小米粥", None, False), ("黑芝麻糊", None, False)])],
            4: [("面点", [("韭菜盒子", None, False), ("水煎包", None, False)]), ("汤粥", [("胡辣汤", None, False), ("现磨豆浆", None, False)])],
            5: [("面点", [("牛肉烧麦", None, False), ("鸡蛋灌饼", None, False)]), ("汤粥", [("八宝粥", None, False), ("热鲜奶", None, False)])],
        },
    ),
    "lunch": (
        "2026年新华保险大厦自助餐单（示例）",
        {
            1: [("热菜", [("菜豆炖猪手", None, False), ("香炸琵琶腿", None, False), ("农家小炒肉", None, False), ("手掰老豆腐", None, False), ("松仁炒玉米", None, False), ("炝炒西兰花", None, False)]), ("铁板烧", [("铁板海鲜河粉", None, False)]), ("小吃", [("牛肉拉面", None, False), ("大葱猪肉饺子", None, False)]), ("汤粥", [("菠菜蛋汤", None, False), ("二米粥", None, False)]), ("主食", [("米饭/馒头", None, False), ("酥皮蛋挞", None, False)]), ("水果", [("水果四种", None, False)]), ("蔬果沙拉", [("蔬果沙拉", None, False)])],
            2: [("热菜", [("香辣羊小腿", None, False), ("糖醋里脊", None, False), ("青蒜炒肉片", None, False), ("酱焖炖冬瓜", None, False), ("剁椒黄豆芽", None, False), ("草菇扒菜心", None, False)]), ("铁板烧", [("铁板鸡翅中", None, False)]), ("小吃", [("茄丁打卤面", None, False), ("鲜肉蒸饺", None, False)]), ("汤粥", [("西红柿蛋汤", None, False), ("棒渣粥", None, False)]), ("主食", [("烤红薯", None, False), ("千层饼", None, False)]), ("水果", [("水果四种", None, False)]), ("蔬果沙拉", [("蔬果沙拉", None, False)])],
            3: [("热菜", [("酱龙骨", None, False), ("黑椒烤鸭脯", None, False), ("鱼香肉丝", None, False), ("脆皮冻豆腐", None, False), ("西红柿鸡蛋", None, False), ("菠菜炒菌菇", None, False)]), ("铁板烧", [("铁板虾仁疙瘩", None, False)]), ("小吃", [("豆花鱼", None, False), ("重庆小面", None, False)]), ("汤粥", [("酸辣汤", None, False), ("红豆粥", None, False)]), ("主食", [("米饭/馒头", None, False), ("曲奇饼干", None, True)]), ("水果", [("水果四种", None, False)]), ("蔬果沙拉", [("蔬果沙拉", None, False)])],
            4: [("热菜", [("麻辣香锅", None, False), ("红烧带鱼", None, False), ("老北京爆三样", None, False), ("酸辣土豆丝", None, False), ("番茄松菜花", None, False), ("香菇油菜", None, False)]), ("铁板烧", [("铁板鸡排", None, False)]), ("小吃", [("水煮肉片", None, False), ("酸菜牛肉面", None, False)]), ("汤粥", [("紫菜蛋汤", None, False), ("紫米粥", None, False)]), ("主食", [("羊肉馅饼", None, False), ("炸春卷", None, False)]), ("水果", [("水果四种", None, False)]), ("蔬果沙拉", [("蔬果沙拉", None, False)])],
            5: [("热菜", [("冬瓜炖肘子", None, False), ("香菇滑鸡块", None, False), ("尖椒炒肉丝", None, False), ("肉什萝卜", None, False), ("西芹炒木耳", None, False), ("白菜炖豆腐", None, False)]), ("铁板烧", [("铁板月牙骨", None, False)]), ("小吃", [("羊肉泡馍", None, False), ("酸辣粉", None, False)]), ("汤粥", [("青萝卜鸡蛋汤", None, False), ("小米粥", None, False)]), ("主食", [("炸薯条", None, False), ("肉龙", None, False)]), ("水果", [("水果四种", None, False)]), ("蔬果沙拉", [("蔬果沙拉", None, False)])],
        },
    ),
    "dinner": (
        "新华保险总公司员工餐厅（晚餐）食谱（示例）",
        {
            1: [("凉菜", [("酱牛肉", 15.0, False), ("卤鸭头", 10.0, False), ("木耳拌苦菊", 5.0, False), ("黄瓜花生米", 5.0, False)]), ("热菜", [("红烧带鱼", 10.0, False), ("蒜苔肉片", 8.0, False), ("反光待核对菜品", 5.0, True)]), ("麻辣烫", [("自选麻辣烫", None, False)]), ("主食", [("面条/饺子", 6.0, False), ("炒饭", 6.0, False), ("米饭", 1.0, False)])],
            2: [("凉菜", [("红油拌鸭肠", 12.0, False), ("五香卤鸡", 10.0, False), ("姜汁皮蛋", 5.0, False)]), ("热菜", [("毛血旺", 12.0, False), ("黑椒肉片", 8.0, False), ("蒜蓉油麦菜", 5.0, False)]), ("麻辣烫", [("现烤羊肉串", None, False)]), ("主食", [("面条/饺子", 6.0, False), ("肉包子", 2.0, False)])],
            3: [("凉菜", [("酱猪蹄", 15.0, False), ("柠檬凤爪", 10.0, False), ("松仁菠菜", 5.0, False)]), ("热菜", [("麻辣香锅", 12.0, False), ("梅菜扣肉", 12.0, False), ("反光遮挡格", 5.0, True)]), ("麻辣烫", [("自选麻辣烫", None, False)]), ("主食", [("炒饭", 6.0, False), ("小米粥", 2.0, False)])],
            4: [("凉菜", [("口水鸡", 10.0, False), ("凉拌牛百叶", 10.0, False), ("糖醋拌藕片", 5.0, False)]), ("热菜", [("红烧牛腩", 15.0, False), ("青椒松果肉丝", 8.0, False), ("清炒快菜", 5.0, False)]), ("麻辣烫", [("现烤羊肉串", None, False)]), ("主食", [("面条/饺子", 6.0, False), ("烙饼", 2.0, False)])],
            5: [("凉菜", [("酱牛肉", 15.0, False), ("蒜泥肘子", 10.0, False), ("小葱拌豆腐", 5.0, False)]), ("热菜", [("土豆炖鸡块", 12.0, False), ("鱼香肉丝", 8.0, False), ("青椒炒鸡蛋", 5.0, False)]), ("麻辣烫", [("自选麻辣烫", None, False)]), ("主食", [("炒疙瘩", 6.0, False), ("米饭", 1.0, False)])],
        },
    ),
}


def build_demo_week_menu() -> WeekMenuResponse:
    ctx = get_week_context()
    now_iso = now_utc_iso()
    uploader = UploaderBriefDTO(
        id="demo-user",
        nickname="示例演示",
        avatar_type="preset",
        avatar_value="chef-blue",
    )

    slots: dict[str, MenuSlotDTO] = {}
    for slot_name in ("breakfast", "lunch", "dinner"):
        title, day_map = _DEMO_DATA[slot_name]
        dishes: list[DishItemDTO] = []
        sort_idx = 0
        glare_count = 0
        for day_id, cats in day_map.items():
            for cat, items in cats:
                for dish_name, price, is_glare in items:
                    if is_glare:
                        glare_count += 1
                    dishes.append(
                        DishItemDTO(
                            id=f"demo-{slot_name}-{day_id}-{sort_idx}",
                            week_key=ctx.week_key,
                            meal_slot=slot_name,  # type: ignore[arg-type]
                            day_of_week=day_id,
                            category=cat,
                            name=dish_name,
                            price_yuan=price,
                            tags=[],
                            sort_order=sort_idx,
                            ocr_confidence=0.45 if is_glare else 0.92,
                            needs_review=is_glare,
                            review_reason="glare" if is_glare else None,
                            confirm_count=1 if is_glare else 3,
                            craving_count=(sort_idx * 3 + 7) % 19 + 2,
                            user_craved=False,
                            source_submission_id=f"demo-sub-{slot_name}",
                            last_editor_nickname="示例演示",
                            updated_at=now_iso,
                        )
                    )
                    sort_idx += 1

        today_dishes = [d for d in dishes if d.day_of_week == ctx.effective_workday and not d.needs_review]
        top_today = sorted(today_dishes, key=lambda x: x.craving_count, reverse=True)[:3]

        sub = SubmissionSummaryDTO(
            id=f"demo-sub-{slot_name}",
            week_key=ctx.week_key,
            meal_slot=slot_name,  # type: ignore[arg-type]
            status="confirmed",
            uploader=uploader,
            original_url="",
            cropped_url="",
            thumb_url="",
            width=1200,
            height=900,
            clarity_score=88.5,
            clarity_grade="ultra",
            clarity_breakdown=ClarityBreakdown(
                resolution=90.0, sharpness=89.0, gradient=86.0,
                contrast=91.0, exposure=85.0, glare_ratio=0.03, tips=[],
            ),
            ocr_confidence=0.91,
            parsed_title=title,
            parsed_date_range=ctx.label,
            is_canonical=True,
            is_marked_incomplete=False,
            points_awarded=0,
            created_at=now_iso,
            confirmed_at=now_iso,
        )
        slots[slot_name] = MenuSlotDTO(
            meal_slot=slot_name,  # type: ignore[arg-type]
            has_menu=True,
            sheet_title=title,
            date_range_text=ctx.label,
            canonical_submission=sub,
            submission_count=1,
            glare_pending_count=glare_count,
            dishes=dishes,
            top_cravings_today=top_today,
        )

    return WeekMenuResponse(
        week_key=ctx.week_key,
        week_start_date=ctx.week_start_date,
        week_end_date=ctx.week_end_date,
        label=ctx.label,
        is_current_week=True,
        today_day_of_week=ctx.today_day_of_week,
        is_weekend=ctx.is_weekend,
        suggested_meal_slot=ctx.suggested_meal_slot,
        is_demo=True,
        slots=WeekSlotsMap(
            breakfast=slots["breakfast"],
            lunch=slots["lunch"],
            dinner=slots["dinner"],
        ),
        recent_revisions=[],
    )
