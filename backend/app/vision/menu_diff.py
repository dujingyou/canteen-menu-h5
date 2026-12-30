"""Normalized Chinese dish Levenshtein diff & non-destructive merge engine."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
from typing import Any

from app.schemas import DiffEntryDTO, DiffSummaryDTO

_WS_PUNCT_RE = re.compile(r"[\s·•\-—_/\\()（）\[\]【】,，.。:：;；!！?？'\"]+")


def normalize_dish_name(name: str) -> str:
    """Normalize Chinese dish name for comparison (strip whitespace and punctuation)."""
    return _WS_PUNCT_RE.sub("", name.strip()).lower()


def _levenshtein_ratio(a: str, b: str) -> float:
    if a == b:
        return 1.0
    la, lb = len(a), len(b)
    if la == 0 or lb == 0:
        return 0.0
    prev = list(range(lb + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    dist = prev[lb]
    return max(0.0, 1.0 - dist / float(max(la, lb)))


def _get_field(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        # Simple camelCase fallback
        parts = key.split("_")
        camel = parts[0] + "".join(p.title() for p in parts[1:])
        return obj.get(camel, default)
    return getattr(obj, key, default)


@dataclass(frozen=True)
class DiffResult:
    summary: DiffSummaryDTO
    item_match_ratio: float


@dataclass(frozen=True)
class MergePlan:
    to_insert: list[dict[str, Any]] = field(default_factory=list)
    to_update: list[dict[str, Any]] = field(default_factory=list)
    confirmed_ids: list[str] = field(default_factory=list)
    glare_filled_ids: list[str] = field(default_factory=list)
    edit_count: int = 0
    glare_fill_count: int = 0


def compute_dish_diff(
    canonical_dishes: list[dict[str, Any]],
    candidate_dishes: list[dict[str, Any]],
) -> DiffResult:
    """Compute dish-level diff grouped by (day_of_week, category)."""
    added: list[DiffEntryDTO] = []
    modified: list[DiffEntryDTO] = []
    removed: list[DiffEntryDTO] = []
    confirmed: list[DiffEntryDTO] = []
    glare_filled: list[DiffEntryDTO] = []

    used_canonical: set[int] = set()
    used_candidate: set[int] = set()

    # Pass 1: exact normalized match on same day
    for j, cand in enumerate(candidate_dishes):
        c_day = int(_get_field(cand, "day_of_week", 1))
        c_cat = str(_get_field(cand, "category", "热菜"))
        c_name = str(_get_field(cand, "name", ""))
        c_norm = normalize_dish_name(c_name)
        c_price = _get_field(cand, "price_yuan")
        c_needs_review = bool(_get_field(cand, "needs_review", False))
        if not c_norm:
            used_candidate.add(j)
            continue

        for i, canon in enumerate(canonical_dishes):
            if i in used_canonical:
                continue
            if int(_get_field(canon, "day_of_week", 1)) != c_day:
                continue
            k_name = str(_get_field(canon, "name", ""))
            k_norm = normalize_dish_name(k_name)
            if k_norm == c_norm:
                used_canonical.add(i)
                used_candidate.add(j)
                k_id = _get_field(canon, "id")
                k_price = _get_field(canon, "price_yuan")
                k_needs_review = bool(_get_field(canon, "needs_review", False))
                entry = DiffEntryDTO(
                    day_of_week=c_day,
                    category=c_cat,
                    existing_dish_id=k_id,
                    old_name=k_name,
                    new_name=c_name,
                    old_price_yuan=k_price,
                    new_price_yuan=c_price,
                    similarity=1.0,
                    was_needs_review=k_needs_review,
                )
                if k_needs_review and not c_needs_review:
                    glare_filled.append(entry)
                elif k_price != c_price and c_price is not None:
                    modified.append(entry)
                else:
                    confirmed.append(entry)
                break

    # Pass 2: fuzzy Levenshtein match on same day (>= 0.55)
    for j, cand in enumerate(candidate_dishes):
        if j in used_candidate:
            continue
        c_day = int(_get_field(cand, "day_of_week", 1))
        c_cat = str(_get_field(cand, "category", "热菜"))
        c_name = str(_get_field(cand, "name", ""))
        c_norm = normalize_dish_name(c_name)
        c_price = _get_field(cand, "price_yuan")
        c_needs_review = bool(_get_field(cand, "needs_review", False))

        best_i = -1
        best_sim = 0.0
        for i, canon in enumerate(canonical_dishes):
            if i in used_canonical:
                continue
            if int(_get_field(canon, "day_of_week", 1)) != c_day:
                continue
            k_norm = normalize_dish_name(str(_get_field(canon, "name", "")))
            sim = _levenshtein_ratio(k_norm, c_norm)
            if sim > best_sim:
                best_sim = sim
                best_i = i

        if best_i >= 0 and best_sim >= 0.55:
            used_canonical.add(best_i)
            used_candidate.add(j)
            canon = canonical_dishes[best_i]
            k_needs_review = bool(_get_field(canon, "needs_review", False))
            entry = DiffEntryDTO(
                day_of_week=c_day,
                category=c_cat,
                existing_dish_id=_get_field(canon, "id"),
                old_name=str(_get_field(canon, "name", "")),
                new_name=c_name,
                old_price_yuan=_get_field(canon, "price_yuan"),
                new_price_yuan=c_price,
                similarity=round(best_sim, 3),
                was_needs_review=k_needs_review,
            )
            if k_needs_review and not c_needs_review:
                glare_filled.append(entry)
            else:
                modified.append(entry)
        else:
            added.append(
                DiffEntryDTO(
                    day_of_week=c_day,
                    category=c_cat,
                    existing_dish_id=None,
                    old_name=None,
                    new_name=c_name,
                    old_price_yuan=None,
                    new_price_yuan=c_price,
                    similarity=None,
                    was_needs_review=False,
                )
            )

    for i, canon in enumerate(canonical_dishes):
        if i in used_canonical:
            continue
        removed.append(
            DiffEntryDTO(
                day_of_week=int(_get_field(canon, "day_of_week", 1)),
                category=str(_get_field(canon, "category", "热菜")),
                existing_dish_id=_get_field(canon, "id"),
                old_name=str(_get_field(canon, "name", "")),
                new_name=None,
                old_price_yuan=_get_field(canon, "price_yuan"),
                new_price_yuan=None,
                similarity=None,
                was_needs_review=bool(_get_field(canon, "needs_review", False)),
            )
        )

    denom = max(len(canonical_dishes), len(candidate_dishes), 1)
    ratio = (len(confirmed) + len(glare_filled) + 0.5 * len(modified)) / float(denom)
    return DiffResult(
        summary=DiffSummaryDTO(
            added=added,
            modified=modified,
            removed=removed,
            confirmed=confirmed,
            glare_filled=glare_filled,
        ),
        item_match_ratio=round(max(0.0, min(1.0, ratio)), 3),
    )


def non_destructive_merge(
    canonical_dishes: list[dict[str, Any]],
    confirmed_dishes: list[dict[str, Any]],
) -> MergePlan:
    """Build a non-destructive merge plan: NEVER deletes existing human-verified dishes.

    - Dishes with matching `id` in canonical: update only if normalized name/price/category
      meaningfully changed, or if a `needs_review` cell is being resolved.
    - New dishes (no `id` and not matching an existing normalized name on same day): insert.
    - Existing dishes absent from candidate: preserved untouched.
    """
    canon_by_id = {str(d["id"]): d for d in canonical_dishes if d.get("id")}
    canon_by_day_norm = {
        (int(d["day_of_week"]), normalize_dish_name(str(d["name"]))): d
        for d in canonical_dishes
    }

    to_insert: list[dict[str, Any]] = []
    to_update: list[dict[str, Any]] = []
    confirmed_ids: list[str] = []
    glare_filled_ids: list[str] = []

    for idx, cand in enumerate(confirmed_dishes):
        c_id = _get_field(cand, "id")
        c_day = int(_get_field(cand, "day_of_week", 1))
        c_cat = str(_get_field(cand, "category", "热菜")).strip()
        c_name = str(_get_field(cand, "name", "")).strip()
        c_norm = normalize_dish_name(c_name)
        c_price = _get_field(cand, "price_yuan")
        c_tags = list(_get_field(cand, "tags", []) or [])
        c_needs_review = bool(_get_field(cand, "needs_review", False))
        c_review_reason = _get_field(cand, "review_reason")
        c_sort = _get_field(cand, "sort_order")

        if not c_name:
            continue

        target = canon_by_id.get(str(c_id)) if c_id else None
        if target is None:
            target = canon_by_day_norm.get((c_day, c_norm))

        if target is not None:
            t_id = str(target["id"])
            t_norm = normalize_dish_name(str(target["name"]))
            t_cat = str(target["category"]).strip()
            t_price = target.get("price_yuan")
            t_needs_review = bool(target.get("needs_review", False))

            name_changed = c_norm != t_norm
            price_changed = (c_price is not None and c_price != t_price)
            cat_changed = c_cat != t_cat
            glare_resolved = t_needs_review and not c_needs_review

            if glare_resolved:
                glare_filled_ids.append(t_id)
                to_update.append({
                    "id": t_id,
                    "day_of_week": c_day,
                    "category": c_cat,
                    "name": c_name,
                    "normalized_name": c_norm,
                    "price_yuan": c_price if c_price is not None else t_price,
                    "tags": c_tags,
                    "needs_review": False,
                    "review_reason": None,
                    "is_glare_fill": True,
                })
            elif name_changed or price_changed or cat_changed:
                to_update.append({
                    "id": t_id,
                    "day_of_week": c_day,
                    "category": c_cat,
                    "name": c_name,
                    "normalized_name": c_norm,
                    "price_yuan": c_price if c_price is not None else t_price,
                    "tags": c_tags,
                    "needs_review": c_needs_review,
                    "review_reason": c_review_reason if c_needs_review else None,
                    "is_glare_fill": False,
                })
            else:
                confirmed_ids.append(t_id)
        else:
            to_insert.append({
                "day_of_week": c_day,
                "category": c_cat,
                "name": c_name,
                "normalized_name": c_norm,
                "price_yuan": c_price,
                "tags": c_tags,
                "needs_review": c_needs_review,
                "review_reason": c_review_reason if c_needs_review else None,
                "sort_order": c_sort if c_sort is not None else idx,
            })

    edit_count = len(to_insert) + sum(1 for u in to_update if not u.get("is_glare_fill"))
    return MergePlan(
        to_insert=to_insert,
        to_update=to_update,
        confirmed_ids=list(dict.fromkeys(confirmed_ids)),
        glare_filled_ids=list(dict.fromkeys(glare_filled_ids)),
        edit_count=edit_count,
        glare_fill_count=len(glare_filled_ids),
    )
