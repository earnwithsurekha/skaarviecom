FROM public.ecr.aws/docker/library/node:20-alpine

WORKDIR /app

RUN apk add --no-cache ca-certificates \
  && mkdir -p /app/certs \
  && wget -O /app/certs/rds-ca.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
  && grep -q -- '-----BEGIN CERTIFICATE-----' /app/certs/rds-ca.pem

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy application code
COPY . .

# Expose port
EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:5000/api/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Apply the idempotent chat schema migration before starting the application
CMD ["sh", "-c", "npm run migrate:chat && node server.js"]
