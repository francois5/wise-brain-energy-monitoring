# Deux étapes : on construit la page avec Node, puis on ne garde que les fichiers statiques,
# servis par nginx (image finale légère, sans Node ni code source).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
