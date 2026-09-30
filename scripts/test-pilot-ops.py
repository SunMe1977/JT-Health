import importlib.util, tempfile, unittest, os, time
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def load(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
monitor=load('pilot-monitor')
auth=load('backup-auth')
release=load('pilot-release')
preflight=load('pilot-preflight')
latency=load('pilot-load-check')
evaluation=load('evaluate-pilot')

class PilotOpsTest(unittest.TestCase):
    def test_outage_is_debounced_and_recovery_emitted_once(self):
        state={}
        for _ in range(2):
            state,event=monitor.transition(state,False);self.assertIsNone(event)
        state,event=monitor.transition(state,False);self.assertEqual(event,'unavailable')
        state['alert']=True
        state,event=monitor.transition(state,False);self.assertIsNone(event)
        state,event=monitor.transition(state,True);self.assertEqual(event,'recovered')
        state['alert']=False
        _,event=monitor.transition(state,True);self.assertIsNone(event)
    def test_modified_backup_or_wrong_key_fails_authentication(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'encrypted.dump';p.write_bytes(b'encrypted payload')
            first=auth.signature(p,'strong test passphrase')
            self.assertNotEqual(first,auth.signature(p,'different test passphrase'))
            p.write_bytes(b'modified payload')
            self.assertNotEqual(first,auth.signature(p,'strong test passphrase'))
    def test_env_values_are_data_not_shell_commands(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'pilot.env';p.write_text('JWT_SECRET=$(never-execute)\n# comment\n')
            self.assertEqual(release.read_env(p)['JWT_SECRET'],'$(never-execute)')
    def test_ambiguous_env_configuration_fails_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'pilot.env'
            for value in ['JWT_SECRET=a\nJWT_SECRET=b\n', 'JWT_SECRET="unclosed\n']:
                p.write_text(value)
                with self.assertRaises(ValueError): release.read_env(p)
    def test_preflight_does_not_print_secrets_or_accept_empty_config(self):
        with tempfile.TemporaryDirectory() as directory:
            checks=preflight.inspect({'JWT_SECRET':'SECRET-SHOULD-NEVER-APPEAR'},Path(directory))
            self.assertNotIn('SECRET-SHOULD-NEVER-APPEAR',str(checks))
            self.assertTrue(any(not row['ok'] for row in checks))
            self.assertFalse(preflight.https_origin('https://user:secret@practice.example'))
            self.assertFalse(preflight.https_origin('http://practice.example'))
            self.assertTrue(preflight.https_origin('https://practice.example'))
    def test_monitor_detects_missing_old_and_future_stamps(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'stamp'
            self.assertFalse(monitor.fresh(p,60))
            p.touch(); now=time.time()
            self.assertTrue(monitor.fresh(p,60,now+1))
            self.assertFalse(monitor.fresh(p,60,now+120))
            self.assertFalse(monitor.fresh(p,60,now-120))
            state=Path(directory)/'state.json'
            monitor.save_state(state,{'failures':3,'alert':True})
            self.assertFalse(state.with_suffix('.pending').exists())
    def test_latency_report_counts_failures_and_tail_latency(self):
        result=latency.summarize([{'ok':i!=0,'ms':i} for i in range(1,21)]+[{'ok':False,'ms':100}])
        self.assertEqual(result['failures'],1)
        self.assertEqual(result['p95_ms'],20)
    def test_automated_clinical_check_never_grants_clinical_approval(self):
        cases=[{'id':'negation','must_preserve':['keine Ausstrahlung'],'must_not_add':['Radikulopathie']}]
        good=evaluation.evaluate(cases,{'negation':'Keine Ausstrahlung'})[0]
        self.assertTrue(good['automated_pass'])
        self.assertEqual(good['clinical_review'],'PENDING')
        for outputs in [{},{'negation':'Ausstrahlung'},{'negation':'Keine Ausstrahlung. Radikulopathie.'}]:
            self.assertFalse(evaluation.evaluate(cases,outputs)[0]['automated_pass'])

if __name__=='__main__':unittest.main()
