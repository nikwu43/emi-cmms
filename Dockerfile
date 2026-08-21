# EMI CMMS - 純 Node.js 單檔後端 + 靜態前端，零 npm 依賴，免 build
FROM node:18-alpine

WORKDIR /app

# 僅複製清單與來源（保持快取層乾淨）
COPY package.json ./
COPY server.js ./
COPY index.html sw.js manifest.webmanifest ./
COPY assets ./assets

# 持久化資料目錄（掛載卷請對應到 /data）
RUN mkdir -p /data
ENV DATA_DIR=/data
ENV NODE_ENV=production

EXPOSE 3000

# 平台會透過 PORT 環境變數注入實際埠號；此 healthcheck 用同一變數
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O - "http://localhost:${PORT:-3000}/api/health" >/dev/null 2>&1 || exit 1

CMD ["node", "server.js"]
