import base64
import hashlib
import http.client
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.parse
import server

class ProviderTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder=tempfile.TemporaryDirectory();server.DB=os.path.join(cls.folder.name,'test.sqlite');server.KEY='synthetic-test-key-'*4
        server.initialize();cls.http=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        threading.Thread(target=cls.http.serve_forever,daemon=True).start()
    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown();cls.http.server_close();cls.folder.cleanup()
    def request(self,path,body=None,headers=None,method=None):
        conn=http.client.HTTPConnection('127.0.0.1',self.http.server_port,timeout=5)
        conn.request(method or ('GET' if body is None else 'POST'),path,body,headers or {})
        response=conn.getresponse();raw=response.read();result=(response.status,dict(response.getheaders()),raw);conn.close();return result
    def authorize(self,tenant):
        verifier=server.token();challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
        status,_,raw=self.request('/oauth/prepare',json.dumps({'tenant':tenant,'state':server.token(),'challenge':challenge}),{'X-Reference-Key':server.KEY})
        self.assertEqual(status,200);path=json.loads(raw)['authorizationPath'].removeprefix('/reference-provider')
        status,headers,_=self.request(path);self.assertEqual(status,200)
        cookie=headers['Set-Cookie'].split(';')[0];ticket=urllib.parse.parse_qs(urllib.parse.urlsplit(path).query)['request'][0]
        status,headers,_=self.request('/oauth/authorize',urllib.parse.urlencode({'request':ticket,'nonce':cookie.split('=')[1],'decision':'allow'}),{'Cookie':cookie})
        self.assertEqual(status,303);code=urllib.parse.parse_qs(urllib.parse.urlsplit(headers['Location']).query)['reference_code'][0]
        return code,verifier
    def exchange(self,code,verifier):
        return self.request('/oauth/token',urllib.parse.urlencode({'grant_type':'authorization_code','code':code,'code_verifier':verifier}),{'Content-Type':'application/x-www-form-urlencoded','X-Reference-Key':server.KEY})
    def access(self,tenant):
        status,_,raw=self.exchange(*self.authorize(tenant));self.assertEqual(status,200);return json.loads(raw)['access_token']
    def test_pkce_and_single_use(self):
        code,verifier=self.authorize(1)
        self.assertEqual(self.exchange(code,'wrong')[0],400)
        self.assertEqual(self.exchange(code,verifier)[0],200)
        self.assertEqual(self.exchange(code,verifier)[0],400)
    def test_tenant_idempotency_and_revision(self):
        access=self.access(2);headers={'Authorization':'Bearer '+access,'Idempotency-Key':'payment-create'}
        body={'kind':'payment','action':'create','data':{'reference':'SYNTHETIC','amountMinor':1000,'feeMinor':10,'currency':'EUR'}}
        status,_,raw=self.request('/commands',json.dumps(body),headers);self.assertEqual(status,200);operation=json.loads(raw)
        self.assertEqual(self.request('/commands',json.dumps(body),headers)[2],raw)
        body['data']['amountMinor']=2000;self.assertEqual(self.request('/commands',json.dumps(body),headers)[0],409)
        other={'Authorization':'Bearer '+self.access(3),'Idempotency-Key':'other'}
        update={'kind':'payment','action':'capture','operationId':operation['id'],'expectedRevision':0,'data':{}}
        self.assertEqual(self.request('/commands',json.dumps(update),other)[0],404)
        headers['Idempotency-Key']='capture';self.assertEqual(self.request('/commands',json.dumps(update),headers)[0],200)
        headers['Idempotency-Key']='stale';self.assertEqual(self.request('/commands',json.dumps(update),headers)[0],409)
    def test_signature_retry_and_deduplication(self):
        headers={'Authorization':'Bearer '+self.access(4)}
        _,_,raw=self.request('/webhooks/subscribe','{}',headers);secret=json.loads(raw)['secret']
        self.request('/webhooks/failures','{"count":2}',headers)
        body=b'{"id":"synthetic-event","event":"TEST"}';stamp=int(time.time())
        signed={**headers,'X-JT-Timestamp':str(stamp),'X-JT-Signature':server.signature(secret,stamp,body)}
        self.assertEqual(self.request('/webhooks/receive',body+b' ',signed)[0],401)
        for expected in (503,503,200,200):self.assertEqual(self.request('/webhooks/receive',body,signed)[0],expected)
        _,_,raw=self.request('/webhooks/receipts',headers=headers);self.assertEqual(len(json.loads(raw)),1)
        self.assertEqual(self.request('/webhooks/subscribe',headers=headers)[0],405)
    def test_authorization_requires_cookie_and_service_secret(self):
        self.assertEqual(self.request('/oauth/prepare','{}')[0],401)
        self.assertEqual(self.request('/operations')[0],401)

if __name__=='__main__': unittest.main()
