"""Explicit synthetic provider: real HTTP, PKCE, durable idempotency and signed deliveries.
No bank, telephone, calendar or transport network is contacted.
"""
import base64
import hashlib
import hmac
import html
import json
import os
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

KEY = os.environ.get('REFERENCE_PROVIDER_KEY', '')
DB = os.environ.get('REFERENCE_DB', '/data/reference.sqlite')
CALLBACK = os.environ.get('REFERENCE_CALLBACK_URL', 'http://backend:8080/api/reference-events')
PUBLIC = os.environ.get('PUBLIC_BASE_URL', 'http://localhost:5173').rstrip('/')
SCOPES = 'calendar:read calendar:write voice:write payment:write transport:write launch/patient patient/Patient.rs patient/DocumentReference.rs'


def digest(value): return hashlib.sha256(value.encode()).hexdigest()
def token(): return secrets.token_urlsafe(32)
def signature(key, stamp, body): return 'v1=' + hmac.new(key.encode(), str(stamp).encode()+b'.'+body, hashlib.sha256).hexdigest()


@contextmanager
def connect():
    db = sqlite3.connect(DB, timeout=10)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize():
    with connect() as db:
        db.executescript('''
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS authorization(id TEXT PRIMARY KEY, tenant INTEGER, challenge TEXT, state TEXT, expires INTEGER, nonce TEXT, code_hash TEXT UNIQUE, used INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS access(token_hash TEXT PRIMARY KEY,tenant INTEGER,expires INTEGER,revoked INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS operation(id TEXT PRIMARY KEY,tenant INTEGER,kind TEXT,state TEXT,data TEXT,revision INTEGER,created INTEGER);
        CREATE TABLE IF NOT EXISTS request(tenant INTEGER,key TEXT,fingerprint TEXT,result TEXT,PRIMARY KEY(tenant,key));
        CREATE TABLE IF NOT EXISTS subscription(tenant INTEGER PRIMARY KEY,secret TEXT,failures INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS receipt(tenant INTEGER,id TEXT,body TEXT,created INTEGER,PRIMARY KEY(tenant,id));
        CREATE TABLE IF NOT EXISTS callback(id TEXT PRIMARY KEY,tenant INTEGER,reference TEXT,state TEXT,attempts INTEGER DEFAULT 0,next_attempt INTEGER);
        ''')


class Invalid(Exception):
    def __init__(self, status, message): self.status, self.message = status, message


def require(condition, message, status=400):
    if not condition: raise Invalid(status, message)


def moment(value):
    try: return datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()
    except (ValueError, TypeError, AttributeError): raise Invalid(400, 'ISO-Zeitpunkt erforderlich')


def validate(kind, data):
    keys = {'calendar': {'resource','start','end'}, 'voice': {'reference','consent','callbackRequested'},
            'payment': {'reference','amountMinor','currency','feeMinor'},
            'transport': {'reference','pickup','destination','accessible','consent'}}
    require(kind in keys and isinstance(data, dict) and set(data) == keys[kind], 'Ungültiger Vertrag')
    require(all(value is not None and len(str(value)) <= 160 for value in data.values()), 'Ungültige Felder')
    if kind == 'calendar':
        require(isinstance(data['resource'],str) and 0 < len(data['resource'].strip()) <= 80, 'Ressource erforderlich')
        start, end = moment(data['start']), moment(data['end'])
        require(time.time() < start < time.time()+365*86400 and start < end <= start+28800, 'Ungültiger Zeitraum')
    else:
        require(isinstance(data['reference'],str) and 0 < len(data['reference'].strip()) <= 80, 'Testreferenz erforderlich')
    if kind == 'payment':
        require(type(data['amountMinor']) is int and type(data['feeMinor']) is int and 0 <= data['feeMinor'] <= data['amountMinor'] <= 10000000 and data['amountMinor'] > 0 and data['currency'] in ('EUR','USD','CHF'), 'Ungültiger Betrag')
    if kind == 'voice': require(type(data['consent']) is bool and type(data['callbackRequested']) is bool, 'Marker fehlen')
    if kind == 'transport':
        require(data['consent'] is True and type(data['accessible']) is bool, 'Explizite Transportfreigabe fehlt')
        require(all(isinstance(data[k],str) and data[k].strip() for k in ('pickup','destination')), 'Route fehlt')


def command(db, tenant, key, body):
    require(isinstance(key,str) and 0 < len(key) <= 100, 'Idempotency-Key erforderlich')
    fingerprint = digest(json.dumps(body, sort_keys=True, separators=(',',':')))
    previous = db.execute('SELECT * FROM request WHERE tenant=? AND key=?',(tenant,key)).fetchone()
    if previous:
        require(previous['fingerprint'] == fingerprint, 'Idempotenzkonflikt',409)
        return json.loads(previous['result'])
    kind, action, data = body.get('kind'), body.get('action'), body.get('data',{})
    db.execute("UPDATE operation SET state='EXPIRED',revision=revision+1 WHERE tenant=? AND kind='calendar' AND state='HELD' AND created<?",(tenant,time.time()-600))
    if not body.get('operationId'):
        require(action == 'create', 'Erste Aktion muss create sein')
        validate(kind,data)
        require(db.execute('SELECT count(*) FROM operation WHERE tenant=?',(tenant,)).fetchone()[0] < 2000, 'Testkontingent erreicht',409)
        if kind == 'calendar':
            for row in db.execute("SELECT data FROM operation WHERE tenant=? AND kind='calendar' AND state IN ('HELD','CONFIRMED')",(tenant,)):
                old = json.loads(row['data'])
                require(not (old['resource']==data['resource'] and moment(data['start']) < moment(old['end']) and moment(data['end']) > moment(old['start'])), 'Ressource belegt',409)
        state = {'calendar':'HELD','voice':'HANDOVER_REQUIRED','payment':'AUTHORIZED','transport':'QUOTED'}[kind]
        identifier = str(uuid.uuid4())
        db.execute('INSERT INTO operation VALUES(?,?,?,?,?,?,?)',(identifier,tenant,kind,state,json.dumps(data),0,time.time()))
        if kind == 'voice': db.execute("INSERT INTO callback(id,tenant,reference,state,next_attempt) VALUES(?,?,?,'PENDING',?)",(str(uuid.uuid4()),tenant,identifier,time.time()))
        result = {'id':identifier,'kind':kind,'state':state,'data':data,'revision':0,'mode':'REFERENCE_SIMULATION'}
    else:
        row = db.execute('SELECT * FROM operation WHERE id=? AND tenant=?',(body['operationId'],tenant)).fetchone()
        require(row is not None,'Vorgang nicht gefunden',404)
        require(row['kind']==kind and type(body.get('expectedRevision')) is int and body['expectedRevision']==row['revision'],'Versionskonflikt',409)
        transitions = {('calendar','HELD','confirm'):'CONFIRMED',('calendar','HELD','cancel'):'CANCELLED',('calendar','CONFIRMED','cancel'):'CANCELLED',
            ('voice','HANDOVER_REQUIRED','accept'):'ACCEPTED',('voice','ACCEPTED','complete'):'COMPLETED',
            ('payment','AUTHORIZED','capture'):'CAPTURED',('payment','AUTHORIZED','cancel'):'CANCELLED',('payment','CAPTURED','refund'):'REFUNDED',
            ('payment','CAPTURED','reconcile'):'RECONCILED',('payment','RECONCILED','refund'):'REFUNDED',('payment','RECONCILED','payout'):'PAID_OUT',
            ('transport','QUOTED','book'):'BOOKED',('transport','QUOTED','cancel'):'CANCELLED',('transport','BOOKED','change'):'BOOKED',('transport','BOOKED','cancel'):'CANCELLED'}
        state = transitions.get((kind,row['state'],action))
        require(state is not None,'Übergang nicht erlaubt',409)
        if action == 'change': validate(kind,data)
        else:
            require(data == {},'Keine neuen Nutzdaten erwartet')
            data = json.loads(row['data'])
        result = {'id':row['id'],'kind':kind,'state':state,'data':data,'revision':row['revision']+1,'mode':'REFERENCE_SIMULATION'}
        db.execute('UPDATE operation SET state=?,data=?,revision=? WHERE id=?',(state,json.dumps(data),result['revision'],row['id']))
    db.execute('INSERT INTO request VALUES(?,?,?,?)',(tenant,key,fingerprint,json.dumps(result)))
    return result


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args): pass
    def reply(self,status,value,content_type='application/json',extra=None):
        data = (json.dumps(value,ensure_ascii=False) if content_type=='application/json' else value).encode('utf-8')
        if getattr(self,'transaction',None) is not None:
            self.transaction.commit()
        self.send_response(status)
        for k,v in {'Content-Type':content_type+'; charset=utf-8','Content-Length':str(len(data)),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',**(extra or {})}.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(data)
    def do_GET(self): self.handle_request()
    def do_POST(self): self.handle_request()
    def handle_request(self):
        try:
            self.connection.settimeout(10)
            path = urllib.parse.urlsplit(self.path).path
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            length = int(self.headers.get('Content-Length','0'))
            require(0 <= length <= 64000 and not self.headers.get('Transfer-Encoding'),'Nutzdaten zu groß',413)
            raw = self.rfile.read(length)
            require(len(raw)==length,'Unvollständige Anfrage')
            with connect() as db:
                self.transaction=db
                db.execute('BEGIN IMMEDIATE')
                if path == '/health': return self.reply(200,{'ready':True,'mode':'REFERENCE_SIMULATION'})
                if path == '/.well-known/smart-configuration':
                    return self.reply(200,{'issuer':PUBLIC+'/reference-provider','authorization_endpoint':PUBLIC+'/reference-provider/oauth/authorize','token_endpoint':PUBLIC+'/reference-provider/oauth/token','grant_types_supported':['authorization_code'],'response_types_supported':['code'],'code_challenge_methods_supported':['S256'],'scopes_supported':SCOPES.split(),'capabilities':['launch-standalone','client-confidential-symmetric','permission-patient']})
                if path == '/oauth/authorize': return self.authorize(db,query,raw)
                if path in ('/oauth/prepare','/oauth/token','/oauth/revoke','/webhooks/subscribe','/webhooks/failures','/webhooks/receive','/commands'):
                    require(self.command == 'POST','POST erforderlich',405)
                body = dict(urllib.parse.parse_qsl(raw.decode())) if path == '/oauth/token' and self.headers.get('Content-Type','').startswith('application/x-www-form-urlencoded') else (json.loads(raw) if raw else {})
                require(isinstance(body,dict),'JSON-Objekt erforderlich')
                service = hmac.compare_digest(self.headers.get('X-Reference-Key',''),KEY) and len(KEY)>=32
                if path == '/oauth/prepare':
                    require(service,'Service-Zugang fehlt',401)
                    require(type(body.get('tenant')) is int and body['tenant']>0 and len(body.get('challenge',''))==43 and 32<=len(body.get('state',''))<=100,'OAuth-Parameter ungültig')
                    ticket=token()
                    db.execute('INSERT INTO authorization(id,tenant,challenge,state,expires) VALUES(?,?,?,?,?)',(ticket,body['tenant'],body['challenge'],body['state'],int(time.time())+600))
                    return self.reply(200,{'authorizationPath':'/reference-provider/oauth/authorize?request='+ticket})
                if path == '/oauth/token':
                    require(service,'Client-Authentifizierung fehlt',401)
                    require(body.get('grant_type') == 'authorization_code','Grant-Typ ungültig')
                    row=db.execute('SELECT * FROM authorization WHERE code_hash=? AND used=0 AND expires>?',(digest(body.get('code','')),time.time())).fetchone()
                    require(row is not None,'Code ungültig',400)
                    challenge=base64.urlsafe_b64encode(hashlib.sha256(body.get('code_verifier','').encode()).digest()).decode().rstrip('=')
                    require(hmac.compare_digest(challenge,row['challenge']),'PKCE ungültig',400)
                    db.execute('UPDATE authorization SET used=1 WHERE id=?',(row['id'],))
                    access=token();db.execute('INSERT INTO access(token_hash,tenant,expires) VALUES(?,?,?)',(digest(access),row['tenant'],int(time.time())+3600))
                    return self.reply(200,{'access_token':access,'token_type':'Bearer','expires_in':3600,'scope':SCOPES,'patient':'sim-'+str(row['tenant']),'mode':'REFERENCE_SIMULATION'})
                bearer=self.headers.get('Authorization','').removeprefix('Bearer ')
                access=db.execute('SELECT * FROM access WHERE token_hash=? AND revoked=0 AND expires>?',(digest(bearer),time.time())).fetchone()
                require(access is not None,'Zugang ungültig oder abgelaufen',401)
                tenant=access['tenant']
                if path=='/oauth/revoke':
                    db.execute('UPDATE access SET revoked=1 WHERE token_hash=?',(digest(bearer),));return self.reply(200,{'revoked':True})
                if path=='/operations' and self.command=='GET':
                    rows=db.execute('SELECT * FROM operation WHERE tenant=? ORDER BY created DESC LIMIT 100',(tenant,))
                    return self.reply(200,[{'id':r['id'],'kind':r['kind'],'state':r['state'],'data':json.loads(r['data']),'revision':r['revision'],'mode':'REFERENCE_SIMULATION'} for r in rows])
                if path=='/commands' and self.command=='POST': return self.reply(200,command(db,tenant,self.headers.get('Idempotency-Key'),body))
                if path=='/webhooks/subscribe':
                    secret=token();db.execute('INSERT OR REPLACE INTO subscription VALUES(?,?,0)',(tenant,secret));return self.reply(200,{'secret':secret})
                if path=='/webhooks/failures':
                    require(type(body.get('count')) is int and 0<=body['count']<=3,'Maximal drei simulierte Fehler')
                    db.execute('UPDATE subscription SET failures=? WHERE tenant=?',(body['count'],tenant));return self.reply(200,{'configured':True})
                if path=='/webhooks/receive':
                    sub=db.execute('SELECT * FROM subscription WHERE tenant=?',(tenant,)).fetchone();require(sub is not None,'Abonnement fehlt',409)
                    stamp=int(self.headers.get('X-JT-Timestamp','0'))
                    require(time.time()-300<=stamp<=time.time()+30 and hmac.compare_digest(signature(sub['secret'],stamp,raw),self.headers.get('X-JT-Signature','')),'Signatur ungültig',401)
                    require(isinstance(body.get('id'),str) and len(body['id'])<=80,'Ereignis-ID erforderlich')
                    if sub['failures']>0:
                        db.execute('UPDATE subscription SET failures=failures-1 WHERE tenant=?',(tenant,));return self.reply(503,{'message':'Simulierter Zustellfehler'})
                    db.execute('INSERT OR IGNORE INTO receipt VALUES(?,?,?,?)',(tenant,body['id'],raw.decode(),time.time()))
                    return self.reply(200,{'received':body['id'],'mode':'REFERENCE_SIMULATION'})
                if path=='/webhooks/receipts': return self.reply(200,[dict(r) for r in db.execute('SELECT id,created FROM receipt WHERE tenant=? ORDER BY created DESC LIMIT 100',(tenant,))])
                if path=='/fhir/Patient/sim-'+str(tenant): return self.reply(200,{'resourceType':'Patient','id':'sim-'+str(tenant),'name':[{'family':'Referenzperson','given':['Synthetische']}],'meta':{'tag':[{'code':'SYNTHETIC'}]}})
                if path=='/fhir/DocumentReference': return self.reply(200,{'resourceType':'Bundle','type':'searchset','total':1,'entry':[{'resource':{'resourceType':'DocumentReference','id':'synthetic-report','status':'current','docStatus':'preliminary','subject':{'reference':'Patient/sim-'+str(tenant)},'content':[{'attachment':{'contentType':'text/plain','data':base64.b64encode(b'Synthetischer Testbericht. Keine reale medizinische Aussage.').decode()}}]}}]})
                raise Invalid(404,'Endpunkt nicht gefunden')
        except Invalid as e:
            self.transaction=None;self.reply(e.status,{'message':e.message})
        except (ValueError,TypeError,KeyError):
            self.transaction=None;self.reply(400,{'message':'Ungültige Anfrage'})
        except Exception:
            self.transaction=None;self.reply(503,{'message':'Referenzdienst nicht verfügbar'})
    def authorize(self,db,query,raw):
        values=urllib.parse.parse_qs(raw.decode()) if self.command=='POST' else query
        ticket=values.get('request',[''])[0]
        row=db.execute('SELECT * FROM authorization WHERE id=? AND used=0 AND expires>?',(ticket,time.time())).fetchone()
        require(row is not None and row['code_hash'] is None,'Anfrage abgelaufen',400)
        if self.command=='GET':
            nonce=token();db.execute('UPDATE authorization SET nonce=? WHERE id=?',(nonce,ticket))
            page=f'''<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Referenzanbieter · Simulation</title><body style="font-family:system-ui;max-width:640px;margin:60px auto;padding:24px"><h1>Simulierten Anbieter verbinden</h1><p>Dies ist kein echtes Patienten-, Bank- oder Transportkonto. Nur synthetische Testdaten.</p><p>JT Health erhält für eine Stunde Zugriff auf Kalender, Telefonie, Zahlungen, Transport und synthetische SMART/FHIR-Daten.</p><form method="post"><input type="hidden" name="request" value="{html.escape(ticket)}"><input type="hidden" name="nonce" value="{nonce}"><button name="decision" value="allow">Simulation autorisieren</button><button name="decision" value="deny">Abbrechen</button></form></body></html>'''
            return self.reply(200,page,'text/html',{'Set-Cookie':'ref_consent='+nonce+'; HttpOnly; SameSite=Strict; Path=/reference-provider/'+('; Secure' if PUBLIC.startswith('https://') else ''),'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"})
        cookie=next((part.strip().split('=',1)[1] for part in self.headers.get('Cookie','').split(';') if part.strip().startswith('ref_consent=')),'')
        require(row['nonce'] and hmac.compare_digest(cookie,row['nonce']) and values.get('nonce',[''])[0]==row['nonce'],'Zustimmungssitzung ungültig',403)
        code=token()
        if values.get('decision')==['allow']:
            db.execute('UPDATE authorization SET code_hash=? WHERE id=?',(digest(code),ticket))
            target='/integrations?'+urllib.parse.urlencode({'reference_code':code,'reference_state':row['state']})
        else:
            db.execute('UPDATE authorization SET used=1 WHERE id=?',(ticket,))
            target='/integrations?reference_error=access_denied'
        return self.reply(303,'','text/plain',{'Location':target,'Set-Cookie':'ref_consent=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/reference-provider/'})


def callbacks():
    while True:
        try:
            with connect() as db:
                rows=db.execute("SELECT * FROM callback WHERE state='PENDING' AND attempts<5 AND next_attempt<=? LIMIT 10",(time.time(),)).fetchall()
            for row in rows:
                body=json.dumps({'id':row['id'],'organisationId':row['tenant'],'event':'VOICE_HANDOVER_REQUIRED','reference':row['reference']},separators=(',',':')).encode()
                stamp=int(time.time()); success=False
                request=urllib.request.Request(CALLBACK,data=body,headers={'Content-Type':'application/json','X-JT-Timestamp':str(stamp),'X-JT-Signature':signature(KEY,stamp,body)})
                try:
                    # Fixed internal callback target; redirects are rejected.
                    class NoRedirect(urllib.request.HTTPRedirectHandler):
                        def redirect_request(self,*args,**kwargs): return None
                    with urllib.request.build_opener(NoRedirect()).open(request,timeout=5) as response: success=200<=response.status<300
                except (OSError,urllib.error.URLError): pass
                with connect() as db:
                    attempts=row['attempts']+1
                    db.execute('UPDATE callback SET state=?,attempts=?,next_attempt=? WHERE id=?',('DELIVERED' if success else ('FAILED' if attempts>=5 else 'PENDING'),attempts,time.time()+min(60,2**attempts),row['id']))
        except Exception: pass
        time.sleep(2)


if __name__=='__main__':
    if len(KEY)<32: raise SystemExit('REFERENCE_PROVIDER_KEY with at least 32 characters is required')
    initialize()
    threading.Thread(target=callbacks,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',8080),Handler).serve_forever()
