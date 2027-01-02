"""Network and output invariants, without any model call or live network."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import wrong_equation
from erp import APP, ErpLab, route

class Guards(unittest.IsolatedAsyncioTestCase):
    def test_arithmetic(self):
        self.assertTrue(wrong_equation('누적잔액표 335,000원-80,000원=210,000원'))
        self.assertTrue(wrong_equation('금액 12,000원 + 15,000원 = 28000원'))
        self.assertFalse(wrong_equation('매출 1,540,000원 - 1,250,000원 = 290,000원'))
        self.assertFalse(wrong_equation('5개 × 9,200원 = 46,000원, 1.5 + 1.5 = 3공수'))
        self.assertFalse(wrong_equation('4.0공수 2026-12-01 ~ 2026-12-31'))

    async def test_private_tab(self):
        channel='http://127.0.0.1:8080/google.firestore.v1.Firestore/'
        async def dispatch(url,verb='POST',nav=False):
            req=SimpleNamespace(url=url,method=verb,is_navigation_request=lambda:nav)
            request=SimpleNamespace(request=req,continue_=AsyncMock(),abort=AsyncMock())
            await route(request)
            return request
        for url,method,nav in [
            (channel+'Write/channel','POST',False),
            ('http://localhost:8080/v1/projects/demo/databases/(default)/documents:test','POST',False),
            ('https://firestore.googleapis.com/','GET',False),
            ('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:update','POST',False),
            ('http://127.0.0.1:3017','GET',True),
            (APP+'/admin/console','GET',True),(APP+'/memos','POST',False),
            ('http://127.0.0.1:5001/callable','POST',False),
        ]:
            r=await dispatch(url,method,nav)
            r.abort.assert_awaited_once()
            r.continue_.assert_not_awaited()
        r=await dispatch(channel+'Listen/channel?database=local')
        r.continue_.assert_awaited_once_with(url=channel.replace(':8080',':8781')+'Listen/channel?database=local')
        r=await dispatch(APP+'/dashboard?devMenu=home','GET',True)
        r.continue_.assert_awaited_once_with()

    def test_preview_only(self):
        lab=ErpLab({},None)
        lab.state={'status':'done','draft':{'title':'가상','body':'검토','key':'valid'}}
        with self.assertRaises(ValueError):
            lab.approve('expired')
        lab.approve('valid')
        self.assertEqual(len(lab.saved),1)
        with self.assertRaises(ValueError):
            lab.approve('valid')
if __name__=='__main__':
    unittest.main()
