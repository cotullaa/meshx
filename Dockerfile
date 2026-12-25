FROM node:22-alpine

WORKDIR /app
COPY package.json server.js index.html style.css app.js console.html console.css console.js ./
COPY sdk ./sdk

ENV NODE_ENV=production
ENV PORT=9090
EXPOSE 9090

CMD ["node", "server.js"]
