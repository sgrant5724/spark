# How the TEST COPY of Publisher is built and started on Railway (docs/TEST-COPY.md, 2026-12-12).
#
# Production is still built by railway.json + nixpacks.toml. Railway stops reading railway.json on
# 1 January 2027 and new services can't use it at all (docs.railway.com/config-as-code), so this file holds
# the same steps in a form that needs no settings on the dashboard: Railway builds a Dockerfile it finds.
# Keep the steps the same as railway.json's until production moves over.
FROM node:22-bookworm-slim

# ffmpeg brings ffprobe, which the branded-short renderer needs; Liberation is the face the post frames and
# image lockups are typeset in; the lib* packages are what headless Chrome links against (nixpacks.toml has
# the same list under Ubuntu 24.04's names).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates openssl unzip ffmpeg fontconfig fonts-liberation \
      libnss3 libnspr4 libasound2 libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libcups2 libglib2.0-0 \
      libgtk-3-0 libdbus-1-3 libdrm2 libgbm1 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 \
      libxrandr2 libpango-1.0-0 libcairo2 libx11-6 libxcb1 libxext6 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# The schema comes first because installing runs `prisma generate`. Dev packages stay: the start command's
# seed runs through tsx.
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# Chrome for branded shorts. This download has died for no stated reason before (railway.json), so: three tries.
RUN (npx --yes hyperframes@0.7.71 browser ensure \
     || (sleep 10 && npx --yes hyperframes@0.7.71 browser ensure) \
     || (sleep 30 && rm -rf /root/.cache/hyperframes && npx --yes hyperframes@0.7.71 browser ensure)) \
 && cp -r /root/.cache/hyperframes /app/.chrome && rm -rf /root/.cache/hyperframes \
 && find /app/.chrome -type f -name chrome-headless-shell | head -1 > /app/.chrome-path \
 && test -s /app/.chrome-path

# Pages drawn at build time carry the tab title too; Railway passes a variable to a build only when it's named here.
ARG PUBLISHER_TEST_COPY
COPY . .
RUN npm run build

ENV NODE_ENV=production
CMD ["sh", "-c", "npx prisma migrate deploy && npm run db:seed && npm run start"]
