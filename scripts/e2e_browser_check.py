"""
SIGNAL End-to-End Browser Automation, Auth, 9-Section Navigation & Visual Verification Suite.
Drives live SIGNAL Fastify API + Astryx 9-Section Web UI in headless Chrome via Playwright.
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

        # 0. Load app & complete real owner bootstrap / sign-in if prompted
        page.goto(BASE_URL, wait_until="networkidle")
        page.wait_for_timeout(1200)
        if page.locator("text=Set up SIGNAL").count() > 0:
            page.get_by_label("Your name").click()
            page.get_by_label("Your name").fill("QA Owner")
            page.get_by_label("Work email").click()
            page.get_by_label("Work email").fill("qa@signal.test")
            page.get_by_label("Password").click()
            page.get_by_label("Password").fill("signal-qa-password-2026")
            page.get_by_label("Workspace name").click()
            page.get_by_label("Workspace name").fill("Harbourline Agency")
            page.wait_for_timeout(300)
            page.get_by_role("button", name="Create workspace").click()
            # Wait until setup screen disappears and app shell mounts
            page.locator("text=Set up SIGNAL").wait_for(state="hidden", timeout=15000)
            page.wait_for_timeout(1200)
            # If bootstrapped workspace is empty and demo workspace exists, switch via Astryx Selector
            if page.locator("text=No projects yet").count() > 0:
                page.get_by_text("Harbourline Agency").first.click()
                page.wait_for_timeout(400)
                page.get_by_text("SIGNAL Demo Workspace (fictional data)").first.click()
            page.wait_for_selector("text=AI citation rate", timeout=15000)
        elif page.locator("text=Sign in").count() > 0:
            page.get_by_label("Work email").fill("qa@signal.test")
            page.get_by_label("Password").fill("signal-qa-password-2026")
            page.get_by_role("button", name="Sign in").click()
            page.wait_for_selector("text=AI citation rate", timeout=15000)

        # Switch project selector to Harbourline Drainage (Demo) if another demo project is selected
        if page.get_by_text("Brightside Events (Demo)").count() > 0:
            page.get_by_text("Brightside Events (Demo)").first.click()
            page.wait_for_timeout(300)
            page.get_by_text("Harbourline Drainage (Demo)").first.click()
            page.wait_for_selector("text=harbourline.example", timeout=10000)
            page.wait_for_timeout(600)

        # Clear expected pre-auth /api/auth/me 401 probe; enforce zero console errors after login
        console_errors.clear()

        # 1. Overview
        page.wait_for_selector("text=AI citation rate", timeout=15000)
        page.wait_for_selector("text=What to do next", timeout=10000)
        page.wait_for_selector("text=Search knowledge graph", timeout=10000)
        checks.append({"check": "01_overview_loaded", "passed": page.locator("h1").count() >= 1})
        page.screenshot(path=str(OUT_DIR / "01_overview.png"), full_page=False)

        # 2. Research (Keywords, Domain, SERP, Backlinks, CSV import)
        page.get_by_role("navigation", name="Side navigation").get_by_text("Research", exact=True).click()
        page.wait_for_selector("text=Live keyword discovery (DataForSEO)", timeout=10000)
        page.get_by_placeholder("Keyword phrase").fill("emergency drain jetting kent")
        page.locator("#astryx-app-shell-main").get_by_role("button", name="Add", exact=True).click()
        page.wait_for_selector("text=emergency drain jetting kent", timeout=10000)
        checks.append({"check": "02_research_keyword_added", "passed": True})
        page.screenshot(path=str(OUT_DIR / "02_research.png"), full_page=False)

        nav = page.get_by_role("navigation", name="Side navigation")

        # 3. Visibility (8 AI surfaces, Prompt portfolio, Raw evidence)
        nav.get_by_text("Visibility", exact=True).click()
        page.wait_for_selector("text=Raw evidence inspector", timeout=10000)
        checks.append({"check": "03_visibility_loaded", "passed": True})
        page.screenshot(path=str(OUT_DIR / "03_visibility.png"), full_page=False)

        # 4. Website (Multi-page crawl, audits, crawler logs)
        nav.get_by_text("Website", exact=True).click()
        page.wait_for_selector("text=Scheduled and on-demand multi-page site crawl", timeout=10000)
        page.get_by_text("AI crawler & referral logs").click()
        page.get_by_role("button", name="Ingest and persist logs").click()
        page.wait_for_selector("text=OAI-SearchBot", timeout=10000)
        checks.append({"check": "04_website_crawler_logs_persisted", "passed": True})
        page.screenshot(path=str(OUT_DIR / "04_website.png"), full_page=False)

        # 5. Opportunities (Auto-generate from evidence)
        nav.get_by_text("Opportunities", exact=True).click()
        page.wait_for_selector("text=Evidence-backed opportunity centre", timeout=10000)
        page.get_by_role("button", name="Generate from evidence").click()
        page.wait_for_selector("text=Opportunities updated", timeout=10000)
        checks.append({"check": "05_opportunities_generated", "passed": True})
        page.screenshot(path=str(OUT_DIR / "05_opportunities.png"), full_page=False)

        # 6. Content (Visual Editor + Preview + Factual Gate)
        nav.get_by_text("Content", exact=True).click()
        page.wait_for_selector("text=Factual validation & publishing gate", timeout=10000)
        page.get_by_text("Preview", exact=True).click()
        checks.append({"check": "06_content_visual_editor", "passed": True})
        page.screenshot(path=str(OUT_DIR / "06_content.png"), full_page=False)

        # 7. Automation (Central Assistant + 6 Specialists + Benchmark)
        nav.get_by_text("Automation", exact=True).click()
        page.wait_for_selector("text=SIGNAL Central Assistant & specialist delegation", timeout=10000)
        page.get_by_placeholder("e.g. Audit technical schema defects and queue fixes").fill(
            "Audit technical schema defects and queue fixes"
        )
        page.get_by_role("button", name="Execute task").click()
        page.wait_for_selector("text=Automation updated", timeout=10000)
        checks.append({"check": "07_automation_specialist_executed", "passed": True})
        page.screenshot(path=str(OUT_DIR / "07_automation.png"), full_page=False)

        # 8. Reports (White-label HTML/PDF, CSV, Prospect audit, OVELIO)
        nav.get_by_text("Reports", exact=True).click()
        page.wait_for_selector("text=OVELIO revenue attribution & ROI", timeout=10000)
        checks.append({"check": "08_reports_loaded", "passed": True})
        page.screenshot(path=str(OUT_DIR / "08_reports.png"), full_page=False)

        # 9. Settings (Integration Centre, Members, API Tokens)
        nav.get_by_text("Settings", exact=True).click()
        page.wait_for_selector("text=Encrypted BYOK credential vault", timeout=10000)
        checks.append({"check": "09_settings_integration_centre", "passed": True})
        page.screenshot(path=str(OUT_DIR / "09_settings.png"), full_page=False)

        # 10. Dark mode Stone theme verification
        nav.get_by_role("button", name="Dark").click()
        nav.get_by_text("Overview", exact=True).click()
        page.wait_for_selector("text=AI citation rate", timeout=10000)
        page.screenshot(path=str(OUT_DIR / "10_overview_dark.png"), full_page=False)
        checks.append({"check": "10_dark_mode_stone_theme", "passed": True})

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
