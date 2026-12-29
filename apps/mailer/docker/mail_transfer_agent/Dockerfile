# Multi-platform support (linux/amd64, linux/arm64)
FROM --platform=$BUILDPLATFORM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
#MAINTAINER Uri Savelchev <alterrebe@gmail.com>

# Packages: update
RUN apk --no-cache add postfix ca-certificates libsasl py3-jinja2

# Add files
COPY docker/mail_transfer_agent/conf /root/conf
RUN mkfifo /var/spool/postfix/public/pickup \
    && ln -s /etc/postfix/aliases /etc/aliases

COPY --chmod=755 docker/mail_transfer_agent/bin/render-template.py /usr/local/bin/

# Runner
COPY docker/mail_transfer_agent/run.sh /root/run.sh
RUN chmod +x /root/run.sh

# Declare
EXPOSE 25

CMD ["ash", "/root/run.sh"]
