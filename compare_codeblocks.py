#!/usr/bin/env python3
"""Compare codeblock styling between blog and reference sites."""

from playwright.sync_api import sync_playwright
import json

def get_codeblock_styles(page, url, screenshot_path):
    """Navigate to URL and extract codeblock styles."""
    page.goto(url)
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(500)
    
    # Find first codeblock
    codeblock = page.locator('figure.shiki').first
    
    # Take screenshot
    codeblock.screenshot(path=screenshot_path)
    
    # Extract computed styles
    styles = codeblock.evaluate("""(el) => {
        const styles = window.getComputedStyle(el);
        const region = el.querySelector('[role="region"]');
        const regionStyles = region ? window.getComputedStyle(region) : null;
        const pre = el.querySelector('pre');
        const preStyles = pre ? window.getComputedStyle(pre) : null;
        const code = el.querySelector('code');
        const codeStyles = code ? window.getComputedStyle(code) : null;
        const line = el.querySelector('.line');
        const lineStyles = line ? window.getComputedStyle(line) : null;
        
        return {
            figure: {
                background: styles.backgroundColor,
                border: styles.border,
                borderRadius: styles.borderRadius,
                boxShadow: styles.boxShadow,
                padding: styles.padding,
                margin: styles.margin,
            },
            region: regionStyles ? {
                padding: regionStyles.padding,
                overflow: regionStyles.overflow,
            } : null,
            pre: preStyles ? {
                background: preStyles.backgroundColor,
                padding: preStyles.padding,
                margin: preStyles.margin,
            } : null,
            code: codeStyles ? {
                fontSize: codeStyles.fontSize,
                lineHeight: codeStyles.lineHeight,
                background: codeStyles.backgroundColor,
            } : null,
            line: lineStyles ? {
                padding: lineStyles.padding,
                minHeight: lineStyles.minHeight,
            } : null,
        };
    }""")
    
    return styles

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context(viewport={'width': 1280, 'height': 1024})
    page = context.new_page()
    page.set_default_timeout(10000)
    
    print("Capturing blog codeblock...")
    blog_styles = get_codeblock_styles(
        page,
        'http://localhost:4321/blog/markdown-style-guide/',
        '.agent-screenshots/blog-codeblock-final.png'
    )
    
    print("Capturing reference codeblock...")
    ref_styles = get_codeblock_styles(
        page,
        'http://localhost:3000/docs/test',
        '.agent-screenshots/ref-codeblock-final.png'
    )
    
    context.close()
    browser.close()
    
    print("\n=== BLOG STYLES ===")
    print(json.dumps(blog_styles, indent=2))
    
    print("\n=== REFERENCE STYLES ===")
    print(json.dumps(ref_styles, indent=2))
    
    # Compare and highlight differences
    print("\n=== DIFFERENCES ===")
    
    def compare_dicts(d1, d2, path=""):
        diffs = []
        for key in set(list(d1.keys()) + list(d2.keys())):
            current_path = f"{path}.{key}" if path else key
            v1 = d1.get(key)
            v2 = d2.get(key)
            
            if isinstance(v1, dict) and isinstance(v2, dict):
                diffs.extend(compare_dicts(v1, v2, current_path))
            elif v1 != v2:
                diffs.append(f"{current_path}: blog={v1} vs ref={v2}")
        
        return diffs
    
    differences = compare_dicts(blog_styles, ref_styles)
    for diff in differences:
        print(f"  {diff}")
