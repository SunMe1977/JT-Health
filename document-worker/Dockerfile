FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-deu tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir pypdfium2==5.13.0 \
    && useradd --uid 10001 --create-home worker
WORKDIR /app
COPY server.py extract.py /app/
USER 10001
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_THREAD_LIMIT=1
EXPOSE 8080
CMD ["python", "server.py"]
