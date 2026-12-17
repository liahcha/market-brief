"""Thin CLI entrypoint for backward compatibility with GitHub Actions & local runs.

Usage:
    python scripts/generate_briefing.py
    python scripts/generate_briefing.py --dry-run --no-ai --output /tmp/briefing.json
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.market_brief.pipeline import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
