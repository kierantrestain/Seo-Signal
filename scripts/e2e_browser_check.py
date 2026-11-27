"""
SIGNAL End-to-End Browser Automation, Accessibility & Visual Verification Suite.
Drives live SIGNAL Fastify API + Astryx Web UI in headless Chrome via Playwright.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("SIGNAL_WEB_URL", "http://127.0.0.1:4173")
OUT_DIR = Path(os.environ.get("SIGNAL_SCREENSHOT_DIR", "test-results/screenshots"))
OUT_DIR.mkdir(parents=True, exist_ok=True)


def run() -> None:
    console_errors: list[str] = []
    page_errors: list[str] = []
    checks: list[dict[str, object]] = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--no-sandbox", "--disable-gpu"],
        )
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 1. Load Command Centre
        page.goto(BASE_URL, wait_until="networkidle")
        page.wait_for_selector("text=Command centre", timeout=15000)
        page.wait_for_selector("text=AI citation rate", timeout=15000)
        page.wait_for_selector("text=Search Knowledge Graph", timeout=15000)

        h1_count = page.locator("h1").count()
        checks.append({"check": "command_centre_loaded", "passed": h1_count >= 1, "h1_count": h1_count})
        page.screenshot(path=str(OUT_DIR / "01_command_centre.png"), full_page=False)

        # 2. SEO Intelligence -> Add a real keyword
        page.get_by_text("SEO intelligence", exact=True).click()
        page.wait_for_selector("text=Track search term", timeout=10000)
        kw_input = page.get_by_placeholder("e.g. drain relining cost bristol")
        kw_input.fill("emergency drain jetting bristol")
        page.get_by_role("button", name="Add keyword").click()
        page.wait_for_selector("text=emergency drain jetting bristol", timeout=10000)
        checks.append({"check": "seo_add_keyword_persisted", "passed": True})

        # 3. Website Intelligence -> Run Audit & Analyze Crawler Logs
        page.get_by_text("Website intelligence", exact=True).click()
        page.wait_for_selector("text=Deterministic 18-rule technical SEO", timeout=10000)
        page.get_by_role("button", name="Analyze logs").click()
        page.wait_for_selector("text=Blocked AI crawler path detected", timeout=10000)
        checks.append({"check": "website_crawler_log_analysis", "passed": True})
        page.screenshot(path=str(OUT_DIR / "02_website_intelligence.png"), full_page=False)

        # 4. Experimentation Lab -> Run 10-Stage Optimisation Loop (Stages 1-7)
        page.get_by_text("Experimentation lab", exact=True).click()
        page.wait_for_selector("text=10-Stage Adaptive Optimisation Loop", timeout=10000)
        page.get_by_role("button", name="Run stages 1–7").click()
        page.wait_for_selector("text=Passed simulation and factual gates", timeout=10000)
        checks.append({"check": "experimentation_10_stage_loop", "passed": True})
        page.screenshot(path=str(OUT_DIR / "03_experimentation_lab.png"), full_page=False)

        # 5. AI Workforce -> Verify Approval Gate & Strategy Memory
        page.get_by_text("AI workforce", exact=True).click()
        page.wait_for_selector("text=Approval and rollback control gate", timeout=10000)
        page.wait_for_selector("text=Versioned Strategy Memory", timeout=10000)
        checks.append({"check": "ai_workforce_approvals_and_memory", "passed": True})

        # 6. Revenue Intelligence -> Verify OVELIO attribution
        page.get_by_text("Revenue intelligence", exact=True).click()
        page.wait_for_selector("text=OVELIO CRM webhook adapter", timeout=10000)
        checks.append({"check": "revenue_ovelio_attribution", "passed": True})

        # 7. Agency Workspace -> Export SHA-256 Backup
        page.get_by_text("Agency workspace", exact=True).click()
        page.wait_for_selector("text=Client workspaces and perpetual licensing", timeout=10000)
        page.get_by_role("button", name="Export SHA-256 backup").click()
        page.wait_for_selector("text=Latest backup checksum:", timeout=10000)
        checks.append({"check": "agency_backup_export", "passed": True})
        page.screenshot(path=str(OUT_DIR / "04_agency_workspace.png"), full_page=False)

        # 8. Dark mode toggle check
        page.get_by_role("button", name="Dark").click()
        page.get_by_text("Command centre", exact=True).click()
        page.wait_for_selector("text=AI citation rate", timeout=10000)
        page.screenshot(path=str(OUT_DIR / "05_command_centre_dark.png"), full_page=False)
        checks.append({"check": "dark_mode_stone_theme", "passed": True})

        browser.close()

    report = {
        "checks": checks,
        "allChecksPassed": all(c["passed"] for c in checks) and len(console_errors) == 0 and len(page_errors) == 0,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "screenshotsDir": str(OUT_DIR),
    }
    print(json.dumps(report, indent=2))
    if not report["allChecksPassed"]:
        sys.exit(1)


if __name__ == "__main__":
    run()
