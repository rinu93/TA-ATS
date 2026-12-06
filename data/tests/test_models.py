from __future__ import annotations

import pytest
from pydantic import ValidationError

from ta_data.models.ats import ApplicationForm, AtsConfig, Pipeline
from ta_data.models.company import (
    THEME_DEFAULTS,
    Brand,
    CompanyProfile,
    Location,
    SiteConfig,
    ThemeMode,
)
from ta_data.models.jobs import Job, Salary
from ta_data.validation.contrast import contrast_ratio


def _stages(*cats: str) -> list[dict[str, str]]:
    return [{"slug": f"s{i}", "name": f"Stage {i}", "category": c} for i, c in enumerate(cats)]


class TestPipeline:
    def test_valid(self) -> None:
        p = Pipeline(slug="p", name="P", stages=_stages("applied", "interview", "hired"))
        assert [s.category for s in p.stages][-1] == "hired"

    @pytest.mark.parametrize(
        ("cats", "msg"),
        [
            (("screening", "hired"), "first stage must be in category 'applied'"),
            (("applied", "applied", "hired"), "exactly one stage"),
            (("applied", "interview"), "needs a stage in category 'hired'"),
            (("applied", "hired", "interview"), "terminal stages must be last"),
        ],
    )
    def test_rules(self, cats: tuple[str, ...], msg: str) -> None:
        with pytest.raises(ValidationError, match=msg):
            Pipeline(slug="p", name="P", stages=_stages(*cats))

    def test_unique_stage_slugs(self) -> None:
        stages = _stages("applied", "hired")
        stages[1]["slug"] = stages[0]["slug"]
        with pytest.raises(ValidationError, match="stage slugs must be unique"):
            Pipeline(slug="p", name="P", stages=stages)


def _ats(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "pipelines": [
            {"slug": "p", "name": "P", "is_default": True, "stages": _stages("applied", "hired")}
        ],
        "custom_fields": [
            {
                "entity": "candidate",
                "key": "auth",
                "label": "Auth",
                "field_type": "single_select",
                "options": [{"value": "yes", "label": "Yes"}, {"value": "no", "label": "No"}],
            },
        ],
        "application_forms": [{"slug": "f", "name": "F", "is_default": True}],
    }
    base.update(overrides)
    return base


class TestAtsConfig:
    def test_needs_exactly_one_default_pipeline(self) -> None:
        cfg = _ats()
        cfg["pipelines"][0]["is_default"] = False  # type: ignore[index]
        with pytest.raises(ValidationError, match="exactly one pipeline"):
            AtsConfig.model_validate(cfg)

    def test_maps_to_must_exist(self) -> None:
        form = {
            "slug": "f",
            "name": "F",
            "is_default": True,
            "questions": [
                {"key": "q", "label": "Q", "field_type": "text", "maps_to": "candidate.nope"}
            ],
        }
        with pytest.raises(ValidationError, match="not a defined custom field"):
            AtsConfig.model_validate(_ats(application_forms=[form]))

    def test_maps_to_type_must_match(self) -> None:
        form = {
            "slug": "f",
            "name": "F",
            "is_default": True,
            "questions": [
                {"key": "q", "label": "Q", "field_type": "text", "maps_to": "candidate.auth"}
            ],
        }
        with pytest.raises(ValidationError, match="does not match"):
            AtsConfig.model_validate(_ats(application_forms=[form]))

    def test_maps_to_options_subset(self) -> None:
        form = {
            "slug": "f",
            "name": "F",
            "is_default": True,
            "questions": [
                {
                    "key": "q",
                    "label": "Q",
                    "field_type": "single_select",
                    "maps_to": "candidate.auth",
                    "options": [{"value": "maybe", "label": "Maybe"}],
                }
            ],
        }
        with pytest.raises(ValidationError, match="subset"):
            AtsConfig.model_validate(_ats(application_forms=[form]))

    def test_select_fields_need_options(self) -> None:
        with pytest.raises(ValidationError, match="need at least one option"):
            AtsConfig.model_validate(
                _ats(
                    custom_fields=[
                        {"entity": "job", "key": "k", "label": "K", "field_type": "multi_select"}
                    ]
                )
            )

    def test_duplicate_question_keys(self) -> None:
        q = {"key": "q", "label": "Q", "field_type": "text"}
        with pytest.raises(ValidationError, match="duplicate question keys: q"):
            ApplicationForm(slug="f", name="F", questions=[q, q])  # type: ignore[list-item]


class TestLocationAndJob:
    def test_unknown_timezone(self) -> None:
        with pytest.raises(ValidationError, match="unknown IANA timezone"):
            Location(slug="x", name="X", city="X", country="X", timezone="Mars/Olympus")

    def test_onsite_location_needs_city(self) -> None:
        with pytest.raises(ValidationError, match="need a city"):
            Location(slug="x", name="X", country="X")

    def test_salary_range(self) -> None:
        with pytest.raises(ValidationError, match="max must be >= min"):
            Salary(min=10, max=5, currency="USD")

    def test_open_job_needs_description_and_publish_date(self) -> None:
        with pytest.raises(ValidationError, match="at least 50 characters"):
            Job(
                slug="j",
                title="J",
                locations=["x"],
                status="open",
                published_at="2026-01-01T00:00:00Z",
                description_md="short",
            )
        with pytest.raises(ValidationError, match="need published_at"):
            Job(slug="j", title="J", locations=["x"], status="open", description_md="x" * 60)

    def test_naive_datetimes_rejected(self) -> None:
        with pytest.raises(ValidationError, match="must include a timezone"):
            Job(slug="j", title="J", locations=["x"], published_at="2026-01-01T00:00:00")

    def test_sections_unique(self) -> None:
        with pytest.raises(ValidationError, match="must not repeat"):
            SiteConfig(sections=["about", "about"])


class TestBrandTheme:
    def test_dark_mode_fills_dark_neutrals(self) -> None:
        brand = Brand(mode="dark", primary="#ff8a3d", primary_foreground="#1a0d03")
        assert brand.background == THEME_DEFAULTS[ThemeMode.DARK]["background"]
        assert brand.text == THEME_DEFAULTS[ThemeMode.DARK]["text"]

    def test_overrides_are_kept(self) -> None:
        brand = Brand(
            mode="dark", primary="#ff8a3d", primary_foreground="#1a0d03", background="#000000"
        )
        assert brand.background == "#000000"

    def test_unreadable_text_is_rejected(self) -> None:
        with pytest.raises(ValidationError, match=r"text #444444 on background"):
            Brand(mode="dark", text="#444444", primary="#ff8a3d", primary_foreground="#000000")

    def test_unreadable_button_text_is_rejected(self) -> None:
        with pytest.raises(ValidationError, match="primary_foreground"):
            Brand(primary="#0f766e", primary_foreground="#115e59")

    def test_light_defaults_still_valid(self) -> None:
        assert Brand().mode is ThemeMode.LIGHT

    @pytest.mark.parametrize(
        ("a", "b", "expected"),
        [("#000000", "#ffffff", 21.0), ("#ffffff", "#ffffff", 1.0), ("#777777", "#ffffff", 4.48)],
    )
    def test_contrast_ratio(self, a: str, b: str, expected: float) -> None:
        assert contrast_ratio(a, b) == pytest.approx(expected, abs=0.01)


class TestSectionsNeedContent:
    def _company(self, **kw: object) -> dict[str, object]:
        return {"name": "X", "about_md": "About", **kw}

    def test_process_section_needs_steps(self) -> None:
        with pytest.raises(ValidationError, match="hiring_process is empty"):
            CompanyProfile.model_validate(self._company(site_config={"sections": ["process"]}))

    def test_highlights_section_needs_highlights(self) -> None:
        with pytest.raises(ValidationError, match="highlights is not set"):
            CompanyProfile.model_validate(self._company(site_config={"sections": ["highlights"]}))

    def test_with_content_is_valid(self) -> None:
        c = CompanyProfile.model_validate(
            self._company(
                site_config={"sections": ["process", "highlights"]},
                hiring_process=[{"title": "Apply", "description": "Send a CV"}],
                highlights={"heading": "H", "items": [{"title": "Bali"}]},
            )
        )
        assert c.highlights is not None and c.highlights.items[0].title == "Bali"
