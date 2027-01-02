"""Use the local user input and buttons. No mocks or agent IDs."""
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright

OUT=Path(__file__).resolve().parents[2]/'.firebase/ff-ui'
OUT.mkdir(exist_ok=True)
URL='http://127.0.0.2:3000/reports/ai-workspace'
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        for width,height in [(1440,900),(384,716)]:
            is_mobile=width<500
            page=await browser.new_page(viewport={'width':width,'height':height},has_touch=is_mobile,is_mobile=is_mobile)
            page.on('pageerror',lambda e:print('ERROR',e))
            await page.goto(URL)
            await page.wait_for_selector('#frame:not([hidden])',timeout=16000)
            await page.evaluate('document.fonts.ready')
            assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            await page.screenshot(path=OUT/f'start{width}.png',full_page=True)
            await page.click('#expand')
            await page.wait_for_selector('dialog[open]')
            await page.click('#close')
            async def ask(q):
                await page.fill('textarea',q)
                n=await page.locator('.assistant').count()
                if is_mobile:await page.tap('#submit')
                else:await page.press('textarea','Enter')
                await page.locator('.assistant').nth(n).wait_for(timeout=120000)
                ans=await page.locator('.assistant').last.text_content()
                print(width,q,ans)
                print('controls',await page.locator('#steps').inner_text())
                return ans.replace(',','')
            if not is_mobile:
                a=await ask('지난달 외부지원 간 곳의 공수와 경비를 포함한 총액을 확인해줘.')
                assert '935000' in a
                await page.screenshot(path=OUT/'first.png')
                await ask('그중 1팀만 골라서 엑셀로 만들어줘.')
                async with page.expect_download() as event:
                    await page.click('#result button',timeout=7000)
                await (await event.value).save_as(OUT/'result.xlsx')
                await page.screenshot(path=OUT/'file.png')
                a=await ask('같은 달 1팀이 외부 지원을 받은 금액은 경비 포함 얼마야?')
                assert '214000' in a and await page.locator('#result button').count()==0
            else:
                a=await ask('스마트 메모에 제목 "장비 점검" 내용 "수요일 점검표 전달"을 넣어서 초안 보여줘.')
                assert '장비 점검' in await page.locator('#result').inner_text()
                await page.screenshot(path=OUT/'review.png',full_page=True)
                await page.tap('#result button',timeout=6000)
                await page.wait_for_selector('#memos summary')
                await page.tap('#memos summary')
                assert '수요일 점검표 전달' in await page.locator('#memos').inner_text()
                assert await page.locator('#result button').count()==0
            await page.screenshot(path=OUT/f'end{width}.png',full_page=True)
            await page.fill('textarea','자재 입고 현황을 확인해줘')
            await page.click('#submit')
            await page.click('#stop',timeout=5000)
            await page.locator('#status').filter(has_text="중단됨").wait_for(timeout=10000)
            print('stopped',width)
            await page.close()
        await browser.close()
asyncio.run(main())
