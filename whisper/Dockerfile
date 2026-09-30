FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN pip install --no-cache-dir faster-whisper==1.2.1
COPY server.py .
RUN useradd --uid 10001 --create-home whisper && mkdir /models && chown whisper:whisper /models
USER whisper
ENV WHISPER_MODEL=base WHISPER_THREADS=2
EXPOSE 8080
CMD ["python", "server.py"]
