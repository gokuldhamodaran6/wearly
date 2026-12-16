#!/bin/sh
# Copies the web app into ./public so the server can serve it. Run from the server folder: sh build.sh
set -e
rm -rf public && mkdir -p public
cp -R ../app/index.html ../app/styles.css ../app/*.js ../app/views ../app/vendor public/
echo "public/ is ready"
