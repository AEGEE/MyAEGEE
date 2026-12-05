# nginx-static - A minimal static file server based on nginx
# This image is used across MyAEGEE services to serve static files and media

FROM nginx:1.31-alpine3.24@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae

LABEL maintainer="AEGEE <info@aegee.org>"

# Expose port 80
EXPOSE 80

# Use STOPSIGNAL for graceful shutdown
STOPSIGNAL SIGTERM

# Run nginx in foreground
CMD ["nginx", "-g", "daemon off;"]
