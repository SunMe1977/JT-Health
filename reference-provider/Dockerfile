FROM python:3.12-slim
RUN useradd --uid 10001 --create-home provider && mkdir /data && chown provider:provider /data
WORKDIR /app
COPY server.py /app/
USER 10001
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 REFERENCE_DB=/data/reference.sqlite
EXPOSE 8080
CMD ["python", "server.py"]
