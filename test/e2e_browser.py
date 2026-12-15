"""End-to-end check of the PAPERFLOW acceptance flow in a real Chrome (Playwright).

Starts the app on a temporary database, drives the UI as two demo users, restarts the server
and checks persistence. Run with: npm run build && python3 test/e2e_browser.py
"""
import asyncio, os, re, subprocess, sys, tempfile, time, zipfile, urllib.request
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("E2E_PORT", "3111"))
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = os.path.join(ROOT, "docs", "screenshots")
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")

def start_server(db):
    env = dict(os.environ, PORT=str(PORT), DB_PATH=db, NODE_OPTIONS="--disable-warning=ExperimentalWarning")
    p = subprocess.Popen(["node", "src/server.js"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE + "/healthz", timeout=0.5); return p
        except Exception: time.sleep(0.1)
    raise RuntimeError("server did not start")

def make_docx(path):
    z = zipfile.ZipFile(path, "w")
    z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr("_rels/.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr("word/document.xml", '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Plain paragraph from docx</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Bold run</w:t></w:r></w:p></w:body></w:document>')
    z.close()

def check(cond, msg):
    if not cond: raise AssertionError(msg)
    print("  ok:", msg)

async def login(page, name):
    await page.goto(BASE)
    await page.click(f"button.account:has-text('{name}')")
    await page.wait_for_selector(".sidebar")

async def switch(page, name):
    await page.click(".user-btn:visible, .avatar-btn:visible")
    await page.click(f".menu-item:has-text('{name}')")
    await page.wait_for_selector(f".toast:has-text('Signed in as {name}')")
    await page.wait_for_selector(".page-title h1")

async def wait_saved(page):
    await page.wait_for_selector(".save-status.saved", timeout=8000)

async def main():
    tmp = tempfile.mkdtemp(prefix="pf-e2e-")
    db = os.path.join(tmp, "app.db")
    make_docx(os.path.join(tmp, "sample.docx"))
    open(os.path.join(tmp, "notes.md"), "w").write("# Meeting notes\n\nSome **bold** text\n\n- one\n- two\n")
    open(os.path.join(tmp, "evil.exe"), "w").write("x")
    server = start_server(db)
    errors = []
    page = None
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
            page = await (await b.new_context(viewport={"width": 1280, "height": 800})).new_page()
            page.set_default_timeout(10000)
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

            try:
                print("1-2. open and sign in as the first demo user")
                await page.goto(BASE); await page.wait_for_selector(".login-panel")
                await page.screenshot(path=f"{SHOTS}/login.png")
                await page.click("button.account:has-text('Durraiz')")
                await page.wait_for_selector(".page-title h1:has-text('Durraiz')")
                check(await page.locator(".row-title:has-text('Welcome to PAPERFLOW')").count() >= 1, "seeded welcome document is listed")
                await page.screenshot(path=f"{SHOTS}/workspace-home.png")

                print("3-4. create and rename a document")
                await page.click(".sidebar >> text=New document")
                await page.wait_for_selector("input.doc-title")
                await page.fill("input.doc-title", "Q1 Plan"); await page.press("input.doc-title", "Enter")

                print("5. headings, bold, italic, bullet list")
                await page.click("[aria-label='Heading 1']"); await page.keyboard.type("Roadmap"); await page.keyboard.press("Enter")
                await page.click("[aria-label='Normal text']")
                await page.click("[aria-label='Bold']"); await page.keyboard.type("Important"); await page.click("[aria-label='Bold']")
                await page.keyboard.type(" and "); await page.click("[aria-label='Italic']"); await page.keyboard.type("subtle"); await page.click("[aria-label='Italic']")
                await page.keyboard.press("Enter")
                await page.click("[aria-label='Heading 2']"); await page.keyboard.type("Goals"); await page.keyboard.press("Enter")
                await page.click("[aria-label='Bulleted list']"); await page.keyboard.type("Ship the editor"); await page.keyboard.press("Enter"); await page.keyboard.type("Write the docs")
                await page.keyboard.press("Enter"); await page.keyboard.press("Enter")
                await page.click("[aria-label='Align center']"); await page.keyboard.type("Centered closing line")
                await page.click("[aria-label='Underline']"); await page.keyboard.type(" underlined"); await page.click("[aria-label='Underline']")
                check(await page.locator(".prose h1").inner_text() == "Roadmap", "heading rendered in editor")
                check("words" in await page.locator(".editor-foot").inner_text(), "word count shown")

                print("6-8. autosave, refresh, formatting intact")
                await page.wait_for_selector(".save-status.pending, .save-status.saving, .save-status.saved")
                await wait_saved(page)
                await page.screenshot(path=f"{SHOTS}/editor.png")
                url = page.url
                await page.reload(); await page.wait_for_selector(".prose h1")
                html = await page.locator(".prose").inner_html()
                check(await page.input_value("input.doc-title") == "Q1 Plan", "title survived refresh")
                for needle in ["<h1", "<h2", "<strong>Important</strong>", "<em>subtle</em>", "<ul", "<u>", "text-align: center"]:
                    check(needle in html, f"{needle} survived refresh")
                doc_id = int(re.search(r"/doc/(\d+)", url).group(1))

                print("9. import .md and .docx; invalid type rejected")
                await page.goto(BASE + "/#/mine"); await page.wait_for_selector(".page-title h1:has-text('My documents')")
                await page.set_input_files("input[type=file]", os.path.join(tmp, "notes.md"))
                await page.wait_for_selector(".prose h1:has-text('Meeting notes')")
                check("<strong>bold</strong>" in await page.locator(".prose").inner_html(), "markdown imported with formatting")
                await page.goto(BASE + "/#/mine"); await page.wait_for_selector(".page-title h1:has-text('My documents')")
                await page.set_input_files("input[type=file]", os.path.join(tmp, "sample.docx"))
                await page.wait_for_selector(".prose:has-text('Plain paragraph from docx')")
                await page.goto(BASE + "/#/mine"); await page.wait_for_selector(".page-title h1:has-text('My documents')")
                await page.set_input_files("input[type=file]", os.path.join(tmp, "evil.exe"))
                await page.wait_for_selector(".toast-error:has-text('not supported')")
                check(True, "unsupported file rejected with a clear message")
                await page.wait_for_selector(".row-title:has-text('notes')")

                print("search")
                await page.fill(".search-input", "meeting")
                await page.wait_for_function("document.querySelectorAll('.rows .row').length === 1")
                check(await page.locator(".rows .row:has-text('notes')").count() == 1, "search narrows results (matches document text)")
                await page.fill(".search-input", "zzzz"); await page.wait_for_selector(".empty h3:has-text('No matches')")
                await page.fill(".search-input", "")

                print("10. share with the second demo user")
                await page.goto(f"{BASE}/#/doc/{doc_id}"); await page.wait_for_selector(".prose h1")
                await page.click("button:has-text('Share')"); await page.wait_for_selector("dialog[open]")
                await page.fill("dialog input[aria-label='Add a person']", "sara")
                await page.click(".suggest-item:has-text('Sara Khan')")
                await page.wait_for_selector(".person:has-text('Sara Khan')")
                await page.screenshot(path=f"{SHOTS}/share-dialog.png")
                await page.click("dialog [aria-label='Close']")

                print("11-13. switch user, open shared doc, edit as editor")
                await switch(page, "Sara Khan")
                await page.goto(BASE + "/#/shared"); await page.wait_for_selector(".row:has-text('Q1 Plan')")
                check(await page.locator(".row:has-text('Q1 Plan') .pill-edit").count() == 1, "shared document shows 'Can edit'")
                await page.screenshot(path=f"{SHOTS}/shared-with-me.png")
                await page.click(".row-title:has-text('Q1 Plan')"); await page.wait_for_selector(".prose h1")
                await page.click(".prose p:has-text('Centered closing line')"); await page.keyboard.press("Control+End"); await page.keyboard.type(" EDITED-BY-SARA")
                await wait_saved(page)

                print("15. second user cannot open unrelated private documents")
                await page.goto(BASE + "/#/mine"); await page.wait_for_selector(".page-title h1:has-text('My documents')")
                check(await page.locator(".row").count() == 0, "second user owns no documents and sees none of Durraiz's private ones")

                print("back to owner: edit visible, then downgrade Sara to viewer")
                await switch(page, "Durraiz Naqvi")
                await page.goto(f"{BASE}/#/doc/{doc_id}"); await page.wait_for_selector(".prose h1")
                check("EDITED-BY-SARA" in await page.locator(".prose").inner_text(), "owner sees the collaborator's edit")
                check("Sara Khan" in await page.locator(".doc-meta").inner_text(), "last editor is shown")
                await page.click("button:has-text('Share')"); await page.wait_for_selector("dialog[open]")
                await page.select_option("dialog select[aria-label='Permission for Sara Khan']", "viewer")
                await page.wait_for_timeout(400); await page.click("dialog [aria-label='Close']")

                print("14. viewer cannot edit")
                await switch(page, "Sara Khan")
                await page.goto(f"{BASE}/#/doc/{doc_id}"); await page.wait_for_selector(".prose h1")
                check(await page.locator(".prose").get_attribute("contenteditable") == "false", "editor is read-only for a viewer")
                check(await page.locator("input.doc-title").get_attribute("readonly") is not None, "title is read-only for a viewer")
                check(await page.locator("[aria-label='Bold']").is_disabled(), "toolbar disabled for a viewer")
                await page.screenshot(path=f"{SHOTS}/viewer.png")
                status = await page.evaluate(f"fetch('/api/documents/{doc_id}', {{method:'PUT', headers:{{'Content-Type':'application/json'}}, body: JSON.stringify({{content:'<p>hax</p>'}})}}).then(r=>r.status)")
                check(status == 403, "server rejects a viewer's write (403)")
                # a private document id the user has no access to
                await switch(page, "Durraiz Naqvi")
                await page.goto(BASE + "/#/"); await page.wait_for_selector(".row:has-text('Welcome to PAPERFLOW')")
                href = await page.get_attribute(".row-title:has-text('Welcome to PAPERFLOW')", "href")
                await switch(page, "Omar Farooq")
                await page.goto(BASE + "/" + href); await page.wait_for_selector("h1:has-text('Document not found')")
                check(True, "a stranger opening a private document by URL gets 'Document not found'")

                print("star, trash, restore")
                await switch(page, "Durraiz Naqvi")
                await page.goto(BASE + "/#/mine"); await page.wait_for_selector(".row")
                await page.click(".row:has-text('Q1 Plan') [aria-label^='Star']")
                await page.goto(BASE + "/#/starred"); await page.wait_for_selector(".row:has-text('Q1 Plan')")
                await page.goto(BASE + "/#/mine"); await page.click(".row:has-text('notes') [aria-label^='More actions']")
                await page.click(".menu-item:has-text('Move to trash')"); await page.click("dialog button:has-text('Move to trash')")
                await page.goto(BASE + "/#/trash"); await page.wait_for_selector(".row:has-text('notes')")
                await page.screenshot(path=f"{SHOTS}/trash.png")
                await page.click(".row:has-text('notes') [aria-label^='More actions']"); await page.click(".menu-item:has-text('Restore')")
                await page.wait_for_selector(".empty h3:has-text('Trash is empty')")
                check(True, "trash and restore work")

                print("responsive")
                m = await (await b.new_context(viewport={"width": 390, "height": 800})).new_page()
                await login(m, "Durraiz") if False else None
                await m.goto(BASE); await m.click("button.account:has-text('Durraiz')"); await m.wait_for_selector(".page-title h1")
                await m.screenshot(path=f"{SHOTS}/mobile-workspace.png")
                await m.goto(f"{BASE}/#/doc/{doc_id}"); await m.wait_for_selector(".prose h1")
                await m.screenshot(path=f"{SHOTS}/mobile-editor.png")
                check(await m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "editor has no horizontal overflow at 390px")

                print("16. restart the application and verify persistence")
                server.terminate(); server.wait(); server = start_server(db)
                await page.goto(BASE + "/#/mine"); await page.reload()
                await page.wait_for_selector(".row:has-text('Q1 Plan')")
                await page.goto(f"{BASE}/#/doc/{doc_id}"); await page.wait_for_selector(".prose h1")
                check("EDITED-BY-SARA" in await page.locator(".prose").inner_text(), "document content persisted across a server restart")
            except Exception:
                await page.screenshot(path='/tmp/e2e-failure.png'); print('URL', page.url); raise
            await b.close()
    finally:
        server.terminate()
    real = [e for e in errors if not re.search(r"status of (401|403|404)", e)]  # deliberate negative checks
    check(not real, f"no unexpected browser errors {real}")
    print("E2E OK")

asyncio.run(main())
