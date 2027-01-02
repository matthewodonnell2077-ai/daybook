#!/bin/sh
# stamp files with a build id so phones pick up new versions
set -e
cd "$(dirname "$0")"
V=$(date +%Y%m%d%H%M%S)
sed -i -E "s#((app|sync)\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#g" index.html
printf "%s" "$V" > version.txt
echo "$V"
