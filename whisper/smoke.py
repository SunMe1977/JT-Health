"""Run inside an isolated Whisper container, using synthetic speech only."""
import io
import http.client
import json
from pathlib import Path
import time
import urllib.error
import urllib.request
import wave

for attempt in range(60):
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/health", timeout=2) as response:
            assert json.load(response)["ready"]
        break
    except (OSError, urllib.error.URLError):
        time.sleep(2)
else:
    raise RuntimeError("Whisper not ready after two minutes")


def upload(audio):
    request = urllib.request.Request("http://127.0.0.1:8080/transcribe", data=audio,
                                     headers={"Content-Type": "audio/wav"}, method="POST")
    return urllib.request.urlopen(request, timeout=110)


with upload(Path("/test/whisper-synthetic.wav").read_bytes()) as response:
    text = json.load(response)["text"]
    assert "test" in text.lower(), text
    print("Synthetic speech recognized:", text, flush=True)

for audio in (b"invalid recording",):
    try:
        upload(audio)
        raise AssertionError("Invalid input accepted")
    except urllib.error.HTTPError as error:
        assert error.code in (400, 413), error.code

# Oversized Content-Length is rejected before reading/uploading the body.
connection = http.client.HTTPConnection("127.0.0.1", 8080, timeout=5)
connection.putrequest("POST", "/transcribe")
connection.putheader("Content-Length", str(10 * 1024 * 1024 + 1))
connection.endheaders()
assert connection.getresponse().status == 413
connection.close()

buffer = io.BytesIO()
with wave.open(buffer, "wb") as recording:
    recording.setnchannels(1)
    recording.setsampwidth(2)
    recording.setframerate(16000)
    recording.writeframes(b"\0" * (121 * 16000 * 2))
try:
    upload(buffer.getvalue())
    raise AssertionError("Overlong recording accepted")
except urllib.error.HTTPError as error:
    assert error.code == 400, error.code
print("PASS: speech, invalid audio, upload size and duration limits", flush=True)
