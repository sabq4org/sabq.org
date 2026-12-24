#!/usr/bin/env bash
# يحوّل نتيجة leader-watch.mjs إلى Issue واحد: يُفتح عند العطل، ولا يتكرر ما دام
# مفتوحًا، ويُغلق عند عودة القائد. التعيين على المالك هو ما يرسل البريد.
# الاستعمال: leader-alert.sh <ok|no-leader|unreachable>   (GH_TOKEN و GITHUB_REPOSITORY)
set -euo pipefail

state="${1:?state is required}"
repo="${GITHUB_REPOSITORY:?}"
owner="${ALERT_ASSIGNEE:-sabq4org}"
marker="[leader-watch]"

open_issue="$(gh api "repos/$repo/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
  --jq "[.[] | select(.title | startswith(\"$marker\"))][0].number // empty")"

case "$state" in
  ok)
    if [[ -n "$open_issue" ]]; then
      gh api "repos/$repo/issues/$open_issue/comments" -f body="عادت المهام المجدولة: إحدى نسخ الخادم تمسك القيادة الآن." >/dev/null
      gh api -X PATCH "repos/$repo/issues/$open_issue" -f state=closed >/dev/null
      echo "closed #$open_issue"
    fi
    exit 0 ;;
  no-leader)
    title="$marker المهام المجدولة متوقفة في خادم سبق"
    body="لم تمسك أي نسخة من الخادم القيادة طوال 5 دقائق. الموقع يعمل، لكن المهام المجدولة متوقفة، ومنها نشر الأخبار المجدولة والإشعارات." ;;
  unreachable)
    title="$marker تعذرت قراءة صحة خادم سبق"
    body="لم يصل من https://api.sabq.org/health عدد كافٍ من الردود السليمة خلال 5 دقائق، فلا يُعرف هل المهام المجدولة تعمل." ;;
  *) echo "unknown state: $state" >&2; exit 64 ;;
esac

if [[ -n "$open_issue" ]]; then
  echo "already open: #$open_issue"
  exit 0
fi

run_url="${GITHUB_SERVER_URL:-https://github.com}/$repo/actions/runs/${GITHUB_RUN_ID:-}"
gh api "repos/$repo/issues" -f title="$title" -f body="$body

نتيجة الفحص: $run_url
يُغلق هذا التنبيه وحده عند عودة القيادة." -f "assignees[]=$owner" --jq '"opened #\(.number)"'
