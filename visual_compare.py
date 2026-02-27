#!/usr/bin/env python3
"""Visual comparison of codeblocks between blog and reference."""

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context(viewport={'width': 1280, height: 1024})
    page = context.new_page()
    page.set_default_timeout(10000)
    
    # Capture blog codeblock
    print("Capturing blog codeblock...")
    page.goto('http://localhost:4321/blog/markdown-style-guide/')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(500)
    
    codeblock = page.locator('figure.shiki').first
    codeblock.screenshot(path='.agent-screenshots/blog-codeblock-updated.png')
    
    # Capture reference codeblock
    print("Capturing reference codeblock...")
    page.goto('http://localhost:3000/docs/test')
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(500)
    
    codeblock = page.locator('figure.shiki').first
    codeblock.screenshot(path='.agent-screenshots/ref-codeblock.png')
    
    print("\nScreenshots saved:")
    print("  Blog: .agent-screenshots/blog-codeblock-updated.png")
    print("  Ref:  .agent-screenshots/ref-codeblock.png")
    
    context.close()
    browser.close()
