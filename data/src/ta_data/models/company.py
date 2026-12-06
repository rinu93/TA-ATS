"""Careers-site content: company profile, culture, perks, testimonials, departments, locations."""

from __future__ import annotations

from enum import StrEnum
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import Field, field_validator, model_validator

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


class Brand(StrictModel):
    primary: HexColor = "#0f766e"
    primary_foreground: HexColor = "#ffffff"
    accent: HexColor = "#f59e0b"
    # "sans" | "serif" heading style for the template.
    heading_font: str = Field(default="sans", pattern=r"^(sans|serif)$")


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
