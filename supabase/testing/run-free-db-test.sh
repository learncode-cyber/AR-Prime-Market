set -u
DB=sb_full_test
S="su postgres -c"
$S "psql -q -d postgres -c 'DROP DATABASE IF EXISTS $DB'" >/dev/null 2>&1
$S "psql -q -d postgres -c 'CREATE DATABASE $DB'" >/dev/null
$S "psql -q -d $DB -c 'CREATE EXTENSION IF NOT EXISTS pgcrypto'" >/dev/null 2>&1
for f in /home/claude/work/AR-Prime-Market-main/supabase/testing/stub_enums.sql /home/claude/work/AR-Prime-Market-main/supabase/testing/supabase_shim.sql /home/claude/work/AR-Prime-Market-main/supabase/testing/stub_tables.sql /home/claude/work/AR-Prime-Market-main/supabase/testing/has_role.sql; do
  $S "psql -v ON_ERROR_STOP=1 -q -d $DB -f $f" >/dev/null 2>&1 && echo "stub ok: $(basename $f)" || echo "stub FAILED: $(basename $f)"
done
cd /home/claude/work/AR-Prime-Market-main/supabase/migrations
$S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/testing/live_fn_stubs.sql" >/dev/null 2>&1 && echo "live-function stubs (already live before the pending migrations): ok"
python3 -c "
import re,glob,os
LIVE='20260620142346'
def ver(f):
    m=re.match(r'(\d{8})(\d{6})?',os.path.basename(f)); return m.group(1)+(m.group(2) or '000000')
for f in sorted(glob.glob('*.sql')):
    if ver(f)>LIVE: print(os.path.basename(f))
" > /home/claude/work/AR-Prime-Market-main/supabase/testing/pending_list.txt
echo "--- pending migrations (in order):"
while read f; do
  if $S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/migrations/$f" > /home/claude/work/AR-Prime-Market-main/supabase/testing/m.log 2>&1; then echo "PASS $f"; else echo "FAIL $f :: $(grep -m1 ERROR /home/claude/work/AR-Prime-Market-main/supabase/testing/m.log | cut -c1-160)"; fi
done < /home/claude/work/AR-Prime-Market-main/supabase/testing/pending_list.txt
echo "--- lock-down proposed SQL:"
$S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/proposed/20261024000000_lock_down_server_only_rpcs.sql" >/home/claude/work/AR-Prime-Market-main/supabase/testing/l.log 2>&1 && echo "PASS lock-down" || echo "FAIL lock-down :: $(grep -m1 ERROR /home/claude/work/AR-Prime-Market-main/supabase/testing/l.log)"
$S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/proposed/20261024000000_lock_down_server_only_rpcs.sql" >/dev/null 2>&1 && echo "PASS lock-down re-run (idempotent)" || echo "FAIL lock-down re-run"
$S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/proposed/20261025000000_create_page_views.sql" >/home/claude/work/AR-Prime-Market-main/supabase/testing/p.log 2>&1 && echo "PASS page_views" || echo "FAIL page_views :: $(grep -m1 ERROR /home/claude/work/AR-Prime-Market-main/supabase/testing/p.log)"
$S "psql -v ON_ERROR_STOP=1 -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/proposed/20261025000000_create_page_views.sql" >/dev/null 2>&1 && echo "PASS page_views re-run (idempotent)" || echo "FAIL page_views re-run"
echo "--- privilege probe (anon may execute?):"
$S "psql -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/testing/probe.sql"
echo "--- role matrix:"
$S "psql -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/testing/roletest.sql" 2>&1 | grep -E "NOTICE:  (PASS|FAIL)|NOTICE:  (PASS|FAIL) " | sed 's/^psql:[^ ]* NOTICE:  //;s/^NOTICE:  //' | cut -c1-160
echo "TOTAL PASS: $($S "psql -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/testing/roletest.sql" 2>&1 | grep -c 'PASS')  FAIL: $($S "psql -q -d $DB -f /home/claude/work/AR-Prime-Market-main/supabase/testing/roletest.sql" 2>&1 | grep -c 'FAIL')"
