#!/bin/bash
# Shows every new line that looks like a limit: a cap, a block, a wait or a question to the user.
# Run it before a change is called done, and go through each line: did the owner ask for it, or does the feature break without it?
#   ci/new-limits.sh            the changes that are not committed yet
#   ci/new-limits.sh main       everything since main
cd "$(dirname "$0")/.." || exit 1
git diff "${1:-HEAD}" -U0 -- pc/src pc/ui android/app/src/main/java \
  | grep '^+' | grep -v '^+++' \
  | grep -n -i -E "slice\(0, ?[0-9]|substring\(0, ?[0-9]|\.length\(?\)? ?[<>]=? ?[0-9]{2,}|NOT (done|kept|run|shown)|can't|cannot|isn't allowed|not allowed|at most|no more than|timeout|setTimeout\([^,]*, ?[0-9]{4,}|postDelayed|confirm\(|yes\(|may\(|Only the user|refus|Math\.min\([0-9]|must |never |only when|only if" \
  | cut -c1-240
echo "--- $(git diff "${1:-HEAD}" --stat -- pc/src pc/ui android/app/src/main/java | tail -1)"
