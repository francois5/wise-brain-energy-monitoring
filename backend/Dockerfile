# Une seule image pour tout le backend : migrations, import des prix, synchro et API.
# Le docker-compose.yml choisit la commande à lancer pour chaque service.
# Pas d'étape de compilation : Node 22 exécute le TypeScript directement (il efface les types).
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Les dépendances d'abord : cette couche reste en cache tant que package*.json ne changent pas.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY migrations ./migrations

# Pas de droits root à l'exécution.
USER node
EXPOSE 3000
CMD ["node", "src/server.ts"]
