# Multi-architecture manifest digest verified against the Docker Official Image registry.
FROM alpine:3.22.6@sha256:5291449c3df73caf6ed85e649dec1b9e818b39a5d8c871e97afc13e9cd5e8fa8
# Direct package versions checked against Alpine v3.22 x86_64 package indices.
RUN apk add --no-cache \
    file=5.46-r2 xxd=9.1.1566-r0 binutils=2.44-r3 \
    coreutils=9.7-r1 exiftool=13.30-r0 \
    7zip=24.09-r0 unzip=6.0-r15 jq=1.8.2-r0 openssl=3.5.10-r0 \
    && mkdir -p /evidence /work /usr/local/share/forensic-workbench \
    && apk info -vv | sort > /usr/local/share/forensic-workbench/packages.txt \
    && chmod 0444 /usr/local/share/forensic-workbench/packages.txt
WORKDIR /work
ENV HOME=/tmp
USER 65534:65534
CMD ["/bin/sh"]
