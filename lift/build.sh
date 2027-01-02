#!/bin/sh
# Stamp the page and the offline copy with one build id, so a phone always runs files from the same build.
set -e
cd "$(dirname "$0")"
V=$(date +%Y%m%d%H%M%S)
sed -i -E "s#((lift|store)\.(js|css))\?v=[0-9]+#\1?v=$V#g; s#^const V = '[0-9]*'#const V = '$V'#" index.html sw.js
printf "%s" "$V" > version.txt
echo "$V"
