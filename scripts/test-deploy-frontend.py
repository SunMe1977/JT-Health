"""Linux test harness: fake Docker/curl, real deploy script and shell error handling."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class DeploymentTest(unittest.TestCase):
    def scenario(self, failure):
        with tempfile.TemporaryDirectory(prefix="jt-deploy-test-") as directory:
            root = Path(directory)
            (root / "scripts").mkdir()
            (root / "frontend").mkdir()
            (root / "bin").mkdir()
            shutil.copyfile(Path(__file__).with_name("deploy-frontend.sh"), root / "scripts/deploy-frontend.sh")
            (root / "scripts/verify-frontend.sh").write_text('[[ "$SCENARIO" != verify ]]\n')
            binaries = {
                "node": '#!/bin/bash\nexit 0\n',
                "curl": '#!/bin/bash\necho \'{"version":"old"}\'\n',
                "docker": '''#!/bin/bash
echo "$*" >> "$CALLS"
case "$*" in
  'compose ps -q frontend') echo old-container ;;
  'inspect --format {{.Image}} old-container') echo sha256:old ;;
  'inspect --format {{.Config.Image}} old-container') echo jt-health-frontend:latest ;;
  'compose exec -T frontend cat /usr/share/nginx/html/version.json') echo '{"version":"old"}' ;;
  'compose build frontend') [[ "$SCENARIO" != build ]] ;;
  'compose up -d --no-deps frontend') [[ "$SCENARIO" != start ]] ;;
esac
''',
            }
            for name, content in binaries.items():
                path = root / "bin" / name
                path.write_text(content)
                path.chmod(0o755)
            environment = {**os.environ, "PATH": str(root / "bin") + os.pathsep + os.environ["PATH"],
                           "SCENARIO": failure, "CALLS": str(root / "calls"), "TMPDIR": str(root)}
            result = subprocess.run(["bash", str(root / "scripts/deploy-frontend.sh")], env=environment,
                                    capture_output=True, text=True, timeout=15)
            self.assertTrue((root / "calls").exists(), result.stdout + result.stderr)
            calls = (root / "calls").read_text()
            if failure:
                self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertIn("image tag sha256:old jt-health-frontend:latest", calls)
                self.assertIn("compose up -d --no-deps --no-build --pull never frontend", calls)
                self.assertIn("Rollback erfolgreich", result.stderr)
            else:
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertNotIn("--no-build", calls)

    def test_success(self): self.scenario("")
    def test_build_failure(self): self.scenario("build")
    def test_start_failure(self): self.scenario("start")
    def test_verification_failure(self): self.scenario("verify")


if __name__ == "__main__": unittest.main()
