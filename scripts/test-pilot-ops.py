import importlib.util, tempfile, unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def load(name):
    spec=importlib.util.spec_from_file_location(name,ROOT/(name+'.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
monitor=load('pilot-monitor')
auth=load('backup-auth')
release=load('pilot-release')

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

if __name__=='__main__':unittest.main()
