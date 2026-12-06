"""Careers-site content: company profile, culture, perks, testimonials, departments, locations."""

from __future__ import annotations

from enum import StrEnum
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator

from ..validation.contrast import contrast_ratio
from .common import AssetUrl, HexColor, HttpUrl, NonEmptyStr, ShortStr, Slug, StrictModel


class SiteSection(StrEnum):
    """Sections of the careers home page. Order in SiteConfig.sections = render order."""

    ABOUT = "about"
    STATS = "stats"
    CULTURE = "culture"
    PERKS = "perks"
    TESTIMONIALS = "testimonials"
    LOCATIONS = "locations"
    JOBS = "jobs"
    HIGHLIGHTS = "highlights"
    PROCESS = "process"


class ThemeMode(StrEnum):
    LIGHT = "light"
    DARK = "dark"


# Neutral palettes per mode. Any of them can be overridden in content.
THEME_DEFAULTS: dict[ThemeMode, dict[str, str]] = {
    ThemeMode.LIGHT: {
        "background": "#fbfaf7",
        "surface": "#ffffff",
        "text": "#1c1917",
        "muted": "#57534e",
        "border": "#e7e5e4",
    },
    ThemeMode.DARK: {
        "background": "#0b1220",
        "surface": "#131c2e",
        "text": "#eef2f8",
        "muted": "#a3b0c4",
        "border": "#26324a",
    },
}

# WCAG 2.1 AA: 4.5:1 for body text, 3:1 for large text and UI components.
TEXT_CONTRAST = 4.5
UI_CONTRAST = 3.0


class Brand(StrictModel):
    """Everything visual about the careers site. Re-theming is a content change."""

    mode: ThemeMode = ThemeMode.LIGHT
    primary: HexColor = "#0f766e"
    primary_foreground: HexColor = "#ffffff"
    accent: HexColor = "#f59e0b"
    # Neutrals: left empty, they come from THEME_DEFAULTS[mode].
    background: HexColor | None = None
    surface: HexColor | None = None
    text: HexColor | None = None
    muted: HexColor | None = None
    border: HexColor | None = None
    heading_font: str = Field(default="sans", pattern=r"^(sans|serif)$")
    # Hero decoration: soft brand glow, or a dotted "journey" route.
    hero_style: str = Field(default="glow", pattern=r"^(glow|journey)$")

    @model_validator(mode="after")
    def _theme(self) -> Brand:
        for key, value in THEME_DEFAULTS[self.mode].items():
            if getattr(self, key) is None:
                setattr(self, key, value)
        assert self.background and self.surface and self.text and self.muted

        checks = [
            ("text", self.text, "background", self.background, TEXT_CONTRAST),
            ("text", self.text, "surface", self.surface, TEXT_CONTRAST),
            ("muted", self.muted, "background", self.background, TEXT_CONTRAST),
            ("muted", self.muted, "surface", self.surface, TEXT_CONTRAST),
            ("primary_foreground", self.primary_foreground, "primary", self.primary, TEXT_CONTRAST),
            ("primary", self.primary, "background", self.background, UI_CONTRAST),
        ]
        problems = [
            f"{a} {ca} on {b} {cb} has contrast {r:.2f}:1, needs {need}:1"
            for a, ca, b, cb, need in checks
            if (r := contrast_ratio(ca, cb)) < need
        ]
        if problems:
            raise ValueError("brand colours are not accessible: " + "; ".join(problems))
        return self


class Stat(StrictModel):
    label: ShortStr
    value: ShortStr


class SocialLink(StrictModel):
    network: str = Field(
        pattern=r"^(linkedin|x|instagram|youtube|github|glassdoor|facebook|website)$"
    )
    url: HttpUrl


class SiteConfig(StrictModel):
    sections: list[SiteSection] = Field(
        default_factory=lambda: [
            SiteSection.ABOUT,
            SiteSection.STATS,
            SiteSection.CULTURE,
            SiteSection.PERKS,
            SiteSection.TESTIMONIALS,
            SiteSection.LOCATIONS,
            SiteSection.JOBS,
        ]
    )
    hero_cta_label: ShortStr = "View open roles"
    jobs_heading: ShortStr = "Open roles"
    culture_heading: ShortStr = "How we work"
    process_heading: ShortStr = "Your hiring journey"
    locations_heading: ShortStr = "Where we work"
    privacy_notice_url: AssetUrl | None = None
    seo_description: str | None = Field(default=None, max_length=300)
    # Shown in the footer and the apply form.
    equal_opportunity_statement: str | None = None

    @field_validator("sections")
    @classmethod
    def _unique_sections(cls, v: list[SiteSection]) -> list[SiteSection]:
        if len(set(v)) != len(v):
            raise ValueError("sections must not repeat")
        return v


class HiringStep(StrictModel):
    title: ShortStr
    description: NonEmptyStr
    # Free text, e.g. "30 min" or "1 week".
    duration: str | None = Field(default=None, max_length=40)


class HighlightItem(StrictModel):
    title: ShortStr
    subtitle: str | None = Field(default=None, max_length=200)
    tag: str | None = Field(default=None, max_length=40)
    image_url: AssetUrl | None = None


class Highlights(StrictModel):
    """Generic showcase: destinations, products, programmes, offices..."""

    eyebrow: str | None = Field(default=None, max_length=60)
    heading: ShortStr
    intro: str | None = None
    items: list[HighlightItem] = Field(min_length=1, max_length=12)


class CompanyProfile(StrictModel):
    name: ShortStr
    legal_name: ShortStr | None = None
    tagline: ShortStr | None = None
    about_md: NonEmptyStr
    mission: str | None = None
    website_url: HttpUrl | None = None
    logo_url: AssetUrl | None = None
    hero_image_url: AssetUrl | None = None
    brand: Brand = Field(default_factory=Brand)
    stats: list[Stat] = Field(default_factory=list, max_length=6)
    social_links: list[SocialLink] = Field(default_factory=list)
    site_config: SiteConfig = Field(default_factory=SiteConfig)
    hiring_process: list[HiringStep] = Field(default_factory=list, max_length=8)
    highlights: Highlights | None = None

    @model_validator(mode="after")
    def _sections_have_content(self) -> CompanyProfile:
        sections = self.site_config.sections
        if SiteSection.PROCESS in sections and not self.hiring_process:
            raise ValueError("site_config.sections includes 'process' but hiring_process is empty")
        if SiteSection.HIGHLIGHTS in sections and self.highlights is None:
            raise ValueError("site_config.sections includes 'highlights' but highlights is not set")
        return self


class CultureValue(StrictModel):
    title: ShortStr
    description: NonEmptyStr
    icon: str | None = None


class Perk(StrictModel):
    title: ShortStr
    description: NonEmptyStr
    category: str | None = None
    icon: str | None = None


class Testimonial(StrictModel):
    person_name: ShortStr
    person_role: ShortStr
    quote: str = Field(min_length=1, max_length=600)
    photo_url: AssetUrl | None = None
    location: Slug | None = None


class Department(StrictModel):
    slug: Slug
    name: ShortStr
    description: str | None = None


class Location(StrictModel):
    slug: Slug
    name: ShortStr
    city: str | None = None
    region: str | None = None
    country: ShortStr
    country_code: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    address: str | None = None
    timezone: str | None = None
    is_remote: bool = False
    is_headquarters: bool = False
    description: str | None = None
    image_url: AssetUrl | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, v: str | None) -> str | None:
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"unknown IANA timezone {v!r}") from exc
        return v

    @model_validator(mode="after")
    def _shape(self) -> Location:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("latitude and longitude must be set together")
        if self.is_remote and self.is_headquarters:
            raise ValueError("a remote location cannot be the headquarters")
        if not self.is_remote and not self.city:
            raise ValueError("on-site locations need a city")
        return self
