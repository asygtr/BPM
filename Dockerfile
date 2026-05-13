FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run db:generate && npm run build && mkdir -p .next/standalone/.next && cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public

EXPOSE 3000

CMD ["sh", "-c", "npm run db:generate && npm run db:push && npm run db:seed && HOSTNAME=0.0.0.0 PORT=3000 node .next/standalone/server.js"]
