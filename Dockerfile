FROM node:18-slim

WORKDIR /app

# Install deps separately for better layer caching
COPY package*.json ./
RUN npm install --production

# Copy source
COPY . .

# Expose app port
EXPOSE 3000

CMD ["npm", "start"]
