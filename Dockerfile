FROM public.ecr.aws/docker/library/node:22-bookworm-slim AS build
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_SKIP_EMAIL_VERIFICATION=false
ENV VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_SKIP_EMAIL_VERIFICATION=$VITE_FIREBASE_SKIP_EMAIL_VERIFICATION
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run typecheck && npm run build
RUN npm prune --omit=dev

FROM public.ecr.aws/docker/library/node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/src ./src
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/drizzle.config.ts ./drizzle.config.ts
RUN mkdir -p /app/data/uploads /app/node_modules/.vite && chown -R node:node /app/data /app/node_modules
USER node
EXPOSE 3000
CMD ["npm", "start"]
