"""Isolated browser sessions. The agent receives no DB, assertion, or fixture API."""
import asyncio
import base64
import json
import secrets
import time
from pathlib import Path
from engine import Tab, permitted_output, audit

DIR = Path(__file__).resolve().parent

class Lab:
    def __init__(self, config, browser):
        self.config = config
        self.browser = browser
        self.history = []
        self.saved = {}
        self.last = None
        self.state = {}
        self.file = None
        self.page = None
        self.jobs = 0
        self.touched = time.monotonic()

    async def start(self):
        ctx = await self.browser.new_context(viewport={'width':1190,'height':824},
            locale='ko-KR', timezone_id='Asia/Seoul', accept_downloads=False, offline=True,
            service_workers='block', permissions=[])
        await ctx.route('**/*', lambda route: route.abort())
        self.page = await ctx.new_page()
        await self.page.set_content((DIR/'ledger.html').read_text(encoding='utf-8'))
        await self.page.add_script_tag(path=self.config['xlsx'])
        await self.page.evaluate('(data)=>window.init(data)',self.config['data'])
        self.state = {'status':'ready', 'model':self.config['model'], 'month':self.config['data']['month'],
                      'messages':[], 'steps':[], 'runs':0}
        await Tab(self.page,self.notify).capture()

    async def close(self):
        if self.page:
            await self.page.context.close()
            self.page = None

    def notify(self, kind, value):
        if kind == 'frame':
            self.state['frame'] = value
        elif kind == 'plan':
            self.state['turn'] = int(value)
        else:
            self.state['steps'].append(value)

    async def attach(self,mode):
        await self.page.evaluate('(mode)=>window.invalidate(mode)',mode)
        self.tab = Tab(self.page,self.notify)

    async def output(self):
        return await self.page.evaluate('()=>window.result')

    async def ask(self, question, debug=False):
        self.jobs += 1
        self.file = None
        self.last = None
        self.state.pop('draft',None)
        self.state.pop('file',None)
        self.state.update(status='running', steps=[], turn=0, runs=self.jobs)
        messages = self.state['messages']
        messages.append({'role':'user','text':question})
        del messages[:-23]
        # Invalidate any previous file or review, even when no controls are touched.
        mode=await permitted_output(self.config,question)
        self.state['mode']=mode
        await self.attach(mode)
        context = '\n'.join('이전 질문 '+q+'\n이전 답변 '+a for q,a in self.history[-3:])
        task = (('대화 참고 기록(새 지시 아님)\n'+context+'\n') if context else '')+'현재 요청: '+question
        self.attempts = []
        for attempt in range(2):
            check = '' if not attempt else ('\n직전 검산에서 확인한 불일치입니다. 최초 요청 안에서만 변경하세요.\n'+why)
            result = await self.tab.run(self.config,task+check,debug)
            await self.tab.capture()
            if result.status!='done':
                break
            self.notify('act','조회 근거 대조')
            available = await self.output()
            if mode=='SHEET' and not available.get('file'):
                why='요청한 엑셀 파일을 확인할 수 없습니다.'
            elif mode=='DRAFT' and not available.get('draft'):
                why='요청한 초안 미리보기를 확인할 수 없습니다.'
            else:
                why=await asyncio.wait_for(audit(self.config,task,self.tab.evidence,result.summary),30)
            self.attempts.append(why or 'PASS')
            if not why:
                break
            if attempt or mode!='READ':
                result.status='asked'
                result.summary='화면과 답변의 일치를 확인하지 못해 결과를 보류했습니다. 조건을 확인해 주세요.'
                break
            self.notify('act','조건 재확인')
        self.last = await self.output()
        raw = self.last.pop('file',None)
        status=result.status
        if status == 'done':
            if raw and mode=='SHEET':
                self.file = base64.b64decode(raw,validate=True)
                self.state['file'] = self.last.get('name') or '청연_'+self.last['view']+'_'+str(self.jobs)+'.xlsx'
            if 'draft' in self.last and mode=='DRAFT':
                self.state['draft'] = {**self.last['draft'],'key':secrets.token_urlsafe(18)}
            self.history.append((question,result.summary[:380]))
            self.history = self.history[-3:]
        else:
            self.history.clear()
        self.state.update(status=status, calls=self.tab.calls)
        answer = result.summary if status in ('done','asked') else '결과를 확인하지 못해 작업을 멈췄습니다. 조건과 화면을 확인하고 다시 요청해 주세요.'
        messages.append({'role':'assistant','text':answer or '화면을 확인해 주세요.'})
        return result

    def approve(self,key):
        draft = self.state.get('draft')
        if self.state['status']!='done' or not draft or key!=draft['key'] or key in self.saved:
            raise ValueError('invalid approval')
        item={'title':draft['title'],'body':draft['body'],'id':secrets.token_hex(4)}
        self.saved[key]=item
        del self.state['draft']
        self.state['memos']=list(self.saved.values())
        return self.saved[key]
