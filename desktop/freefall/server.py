"""Local synthetic DEV only. No ERP, file-system or desktop action endpoint."""
import asyncio
import json
import secrets
import sys
import time
import re
from pathlib import Path
from http import HTTPStatus

DIR = Path(__file__).resolve().parent
sys.path.insert(0,str(DIR))
from erp import ErpLab as Lab
from engine import ROOT
from playwright.async_api import async_playwright

HOST, PORT = '127.0.0.2', 3000
HOSTPORT = f'{HOST}:{PORT}'
STATIC = {
    '/':('text/html; charset=utf-8',DIR/'index.html'),
    '/desk.js':('text/javascript; charset=utf-8',DIR/'desk.js'),
    '/desk.css':('text/css; charset=utf-8',DIR/'desk.css'),
    '/font.woff2':('font/woff2',ROOT/'src/assets/fonts/pretendard/PretendardVariable.woff2')
}
XLSX='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
HEADERS = ("Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n"
           "Referrer-Policy: no-referrer\r\nCross-Origin-Resource-Policy: same-origin\r\n"
           "Permissions-Policy: camera=(), microphone=(), display-capture=(), geolocation=()\r\n"
           "Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'self'; "
           "font-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; "
           "base-uri 'none'; form-action 'none'\r\n")

def respond(value,code=200):
    return code,'application/json; charset=utf-8',json.dumps(value,ensure_ascii=False).encode()

def error(code,message):
    return respond({'error':message},code)

class Host:
    def __init__(self,browser,config):
        self.browser=browser
        self.config=config
        self.labs={}
        self.running=None
        self.creating=False

    async def expire(self):
        while True:
            await asyncio.sleep(60)
            for sid,lab in list(self.labs.items()):
                if time.monotonic()-lab.touched > 1800 and self.running != lab:
                    self.labs.pop(sid,None)
                    await lab.close()

    async def work(self,lab,q):
        try:
            await lab.ask(q)
        except (asyncio.CancelledError,Exception) as exc:
            lab.history.clear()
            lab.file=None
            lab.state.pop('file',None)
            lab.state.pop('draft',None)
            cancelled=isinstance(exc,asyncio.CancelledError)
            lab.state.update(status='stopped' if cancelled else 'error')
            lab.state['messages'].append({'role':'assistant','text':
                '중단했습니다. 새 요청 전에 원장 화면을 확인하세요.' if cancelled else
                '모델 또는 화면 연결을 확인하지 못했습니다. 저장은 실행하지 않았습니다.'})
            if not cancelled:
                print('Local job failed:',type(exc).__name__,flush=True)
        finally:
            self.running=None

    async def api(self,path,data):
        sid=data.get('session','')
        if not isinstance(sid,str):return error(400,'세션을 확인해 주세요.')
        lab=self.labs.get(sid)
        if path=='/api/start':
            if self.creating or (len(self.labs)>=8 and not lab):
                return error(409,'다른 체험 창을 닫고 잠시 후 시도하세요.')
            if lab and lab==self.running:return error(409,'진행 중인 작업을 먼저 중단하세요.')
            self.creating=True
            try:
                if lab:
                    del self.labs[sid]
                    await lab.close()
                sid=secrets.token_urlsafe(32)
                lab=Lab(self.config,self.browser)
                await lab.start()
                self.labs[sid]=lab
                return respond({**lab.state,'session':sid})
            finally:
                self.creating=False
        if not lab:return error(410,'대화 시간이 만료되었습니다. 새 대화를 시작하세요.')
        lab.touched=time.monotonic()
        if path=='/api/state':return respond(lab.state)
        if path=='/api/close' and self.running!=lab:
            del self.labs[sid]
            await lab.close()
            return respond({})
        if data.get('runs')!=lab.state['runs']:return error(409,'진행 상태를 다시 확인하세요.')
        if path=='/api/ask':
            if self.running:return error(409,'다른 작업을 마친 뒤 다시 요청하세요.')
            if lab.jobs>=24:return error(409,'대화 한도에 도달했습니다. 새 대화를 시작하세요.')
            q=data.get('question')
            if not isinstance(q,str) or not q.strip() or len(q)>400 or re.search(r'[\x00-\x08\x0b-\x1f]',q):
                return error(400,'요청을 400자 안으로 입력해 주세요.')
            if re.search(r'(?:\d[. -]?){9}|@|https?://|AIza|비밀\s*번호|주민\s*번호|인증\s*번호',q,re.I):
                return error(400,'개인정보, 인증 정보와 외부 주소는 제외하세요.')
            self.running=lab
            lab.job=asyncio.create_task(self.work(lab,q.strip()))
            await asyncio.sleep(0)
            return respond(lab.state)
        if path=='/api/stop' and lab==self.running:
            lab.job.cancel()
            await asyncio.gather(lab.job,return_exceptions=True)
            return respond(lab.state)
        if path=='/api/file' and lab.file and lab.state.get('file') and lab.state['status']=='done':
            return 200,XLSX,lab.file
        if path=='/api/approve':
            try:
                lab.approve(data.get('key'))
                return respond(lab.state)
            except ValueError:
                return error(409,'현재 검토 중인 초안만 한 번 저장할 수 있습니다.')
        return error(409,'대상 또는 상태가 바뀌었습니다.')

    async def read(self,reader):
        raw=await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'),4)
        lines=raw.decode('latin1').split('\r\n')
        method,url,_=lines[0].split(' ')
        headers={}
        for line in lines[1:]:
            if not line:continue
            key,_,value=line.partition(':')
            key=key.lower()
            if key in headers: return error(400,'중복 헤더')
            headers[key]=value.strip()
        if headers.get('host')!=HOSTPORT or 'transfer-encoding' in headers:
            return error(403,'로컬 DEV에서만 열 수 있습니다.')
        path=url.split('?',1)[0]
        if path in ('/reports/ai-workspace','/freefall'):path='/'
        if method in ('GET','HEAD') and path in STATIC:
            mime,file=STATIC[path]
            return 200,mime,file.read_bytes() if method=='GET' else b''
        if method!='POST' or not path.startswith('/api/'):return error(404,'페이지가 없습니다.')
        if headers.get('origin')!='http://'+HOSTPORT or headers.get('content-type')!='application/json':
            return error(403,'이 실습 창에서만 요청할 수 있습니다.')
        n=int(headers.get('content-length',0))
        if not 2<=n<=4096:return error(400,'입력 길이를 확인하세요.')
        data=json.loads(await asyncio.wait_for(reader.readexactly(n),4))
        if not isinstance(data,dict):return error(400,'요청 형식을 확인하세요.')
        return await self.api(path,data)

    async def serve(self,reader,writer):
        try:
            try:
                status,mime,body=await self.read(reader)
            except Exception as exc:
                print('Request failed:',type(exc).__name__,flush=True)
                status,mime,body=error(400,'요청을 다시 확인해 주세요.')
            response=f'HTTP/1.1 {status} {HTTPStatus(status).phrase}\r\n{HEADERS}Content-Type: {mime}\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n'
            writer.write(response.encode()+body)
            await writer.drain()
        except ConnectionError:
            pass
        finally:
            writer.close()

async def main():
    config=json.loads(sys.stdin.readline())
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        host=Host(browser,config)
        server=await asyncio.start_server(host.serve,HOST,PORT,limit=16384)
        print('Freefall DEV http://'+HOSTPORT+' · '+config['model'],flush=True)
        async with server:await asyncio.gather(server.serve_forever(),host.expire())

if __name__=='__main__':asyncio.run(main())
