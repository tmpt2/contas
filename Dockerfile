FROM node:24-alpine
ARG VERSAO=local
ENV VERSAO=$VERSAO TZ=Europe/Lisbon NODE_NO_WARNINGS=1
COPY app /app
# Sem VOLUME de propósito: se faltar a ligação a /data, a app não arranca, em vez de guardar dados num sítio que se perde.
EXPOSE 8080
HEALTHCHECK --interval=1m --timeout=5s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:8080/saude || exit 1
CMD ["node", "/app/server.js"]
