#!/bin/bash
R="$PWD/results"; (cd pc && timeout 400 node ../ci/winprobe/app.js "$(cygpath -w "$R")" 2>&1 | tail -80)
