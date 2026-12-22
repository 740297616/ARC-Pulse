import os
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import URL
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

REGIONS = {
    "europe": ("Europe", "europe"),
    "north-america": ("North America", "north-america"),
    "south-america": ("South America", "brazil"),
    "asia": ("Asia", "east-asia"),
    "oceania": ("Oceania", "oceania"),
}
MAPS = [
    "Buried City",
    "Dam Battlegrounds",
    "Pendola Pass",
    "Riven Tides",
    "Spaceport",
    "Stella Montis",
    "The Blue Gate",
]
# Taxonomy from Map Conditions (updated 2026-12-22); unrecognised types stay unknown.
MAJOR = {
    "ARC Frigate",
    "Ceasefire",
    "Close Scrutiny",
    "Cold Snap",
    "Electromagnetic Storm",
    "Hidden Bunker",
    "Hurricane",
    "Locked Gate",
    "Night Raid",
    "Snowblind",
}
MINOR = {
    "Bird City",
    "Harvester",
    "Husk Graveyard",
    "Launch Tower Loot",
    "Lush Blooms",
    "Matriarch",
    "Prospecting Probes",
    "Redirection",
    "Uncovered Caches",
}
SOURCES = {
    "metaforge": {"name": "MetaForge", "url": "https://metaforge.app/", "kind": "community"},
    "embark": {
        "name": "ARC Raiders Map Conditions",
        "url": "https://arcraiders.com/map-conditions",
        "kind": "official",
    },
}


def now_utc() -> datetime:
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


def source_code() -> str:
    value = os.getenv("PULSE_SOURCE", "off")
    if value not in (*SOURCES, "off"):
        raise ValueError("Unknown PULSE_SOURCE")
    if value == "embark" and os.getenv("EMBARK_PERMISSION") != "confirmed":
        raise ValueError("The official page adapter requires explicit permission")
    return value


def enabled_regions() -> tuple[str, ...]:
    if source_code() == "off":
        return ()
    selected = tuple(dict.fromkeys(os.getenv("PULSE_REGIONS", ",".join(REGIONS)).split(",")))
    if not set(selected) <= REGIONS.keys():
        raise ValueError("Unknown PULSE_REGIONS value")
    return selected


def interval() -> int:
    seconds = int(os.getenv("PULSE_INTERVAL", "600"))
    if not 300 <= seconds <= 1800:
        raise ValueError("PULSE_INTERVAL must be 300..1800 seconds")
    return seconds


def engine() -> AsyncEngine:
    url: str | URL = os.environ.get("DATABASE_URL", "")
    if not url:
        role = os.environ["DB_USER"]
        password = Path(f"/run/pulse/{role}").read_text().strip()
        url = URL.create(
            "postgresql+asyncpg", username=role, password=password, host="db", database="pulse"
        )
    return create_async_engine(
        url, pool_pre_ping=True, connect_args={"server_settings": {"timezone": "UTC"}, "timeout": 8}
    )
