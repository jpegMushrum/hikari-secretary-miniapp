#!/bin/sh
set -eu
cd /etc/nginx
if [ ! -s localhost.key ] || [ ! -s localhost.crt ]; then
    umask 077
    localhost-cert -host dev.hikari-club.com -ecdsa-curve P256
    mv key.pem localhost.key
    mv cert.pem localhost.crt
fi
