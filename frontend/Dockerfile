FROM node:20-alpine
WORKDIR /app
COPY . .
RUN npm install
RUN npm install axios
ENV HOST=0.0.0.0
CMD ["npm", "run", "dev"]
