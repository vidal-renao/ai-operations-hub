# From the repository root, against a fresh, named loopback Supabase stack only.
$ErrorActionPreference = 'Stop'
$lab = Join-Path $env:LOCALAPPDATA 'HubCrmCutoverLab'
$c = 'supabase_db_hub-crm-cutover-lab'
$db = 'hub_crm_rehearsal'
if (-not ((docker port $c 5432/tcp) -match ':55622$')) { throw 'Wrong container or port' }
$status = @{}
$ErrorActionPreference = 'Continue'
supabase status --workdir $lab -o env 2>$null | ForEach-Object {
  if ($_ -match '^([A-Z_]+)="(.*)"$') { $status[$Matches[1]] = $Matches[2] }
}
$ErrorActionPreference = 'Stop'
if (-not $status.DB_URL -or -not $status.API_URL -or -not $status.SERVICE_ROLE_KEY -or -not $status.ANON_KEY) { throw 'Local Supabase status incomplete' }
$localDb = [Uri]$status.DB_URL
$api = [Uri]$status.API_URL
if ($localDb.Port -ne 55622 -or $localDb.Host -notin @('127.0.0.1','localhost') -or $api.Port -ne 55621 -or $api.Host -notin @('127.0.0.1','localhost')) { throw 'Wrong Supabase destination' }
if ((Test-Path -LiteralPath '.env.local') -or (Test-Path -LiteralPath 'apps/web/.env.local')) { throw 'Preserving existing dotenv files' }
foreach ($file in @('.env.local', 'apps/web/.env.local')) {
  git check-ignore -q -- $file
  if ($LASTEXITCODE -ne 0) { throw 'The local dotenv path must be ignored by Git' }
}

function Run-Sql($sql) {
  $ErrorActionPreference = 'Continue'
  $sql | docker exec -i $c psql -X -q -U postgres -d $db -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw 'Local SQL failed' }
}
function Run-Admin($sql, $database = $db) {
  $ErrorActionPreference = 'Continue'
  $sql | docker exec -i $c sh -c 'PGPASSWORD=$POSTGRES_PASSWORD exec psql -X -w -q -U supabase_admin -v ON_ERROR_STOP=1 -d $1' sh $database
  if ($LASTEXITCODE -ne 0) { throw 'Local administrator SQL failed' }
}
Run-Admin 'CREATE DATABASE hub_crm_rehearsal OWNER postgres;' 'postgres'
Run-Admin 'CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;'
$runtimeSecret = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
$serviceSecret = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
$roles = @"
CREATE ROLE hub_crm_runtime LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$runtimeSecret';
CREATE ROLE hub_crm_service LOGIN NOSUPERUSER BYPASSRLS NOINHERIT NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '$serviceSecret';
"@
try { Run-Admin $roles *> $null } catch { throw 'Could not provision local database roles' }
$dump = Get-Content -Raw -LiteralPath 'packages/db/fixtures/hub-baseline-pg17.sql'
Run-Sql ($dump.Replace('CREATE ROLE anon NOLOGIN;', '').Replace('CREATE ROLE authenticated NOLOGIN;', ''))
Run-Sql @'
INSERT INTO hub.organization (id,name,slug,industry,active_modules) VALUES
('03000000-0000-4000-8000-000000000001','Lex & Partners Legal','lex-partners-legal','legal',ARRAY['legal','crm','documents']),
('03000000-0000-4000-8000-000000000002','Local MSP fixture','novatech-msp','it_msp',ARRAY['crm','msp_crm','itsm']),
('03000000-0000-4000-8000-000000000003','Local hotel fixture','grand-vista-hotel','hotel',ARRAY['crm','hotel']);
INSERT INTO hub.role (tenant_id,name,permissions) VALUES
('03000000-0000-4000-8000-000000000001','Admin',ARRAY['legal.*']),
('03000000-0000-4000-8000-000000000002','Owner',ARRAY['*']),
('03000000-0000-4000-8000-000000000003','Owner',ARRAY['*']);
'@
foreach ($phase in @('rollback','commit','demo')) {
  if ($phase -eq 'demo') { $sql = node packages/db/scripts/render-crm-cutover.mjs demo }
  else { $sql = node packages/db/scripts/render-crm-cutover.mjs structure $phase }
  if ($LASTEXITCODE -ne 0) { throw 'Cannot render migration phase' }
  Run-Sql $sql
  Write-Output ("phase=" + $phase)
  Run-Sql 'SELECT count(*) AS hub_tables FROM pg_tables WHERE schemaname=''hub''; SELECT slug FROM hub.organization ORDER BY slug;'
}
Run-Sql @'
GRANT USAGE ON SCHEMA hub TO hub_crm_service;
GRANT SELECT, INSERT ON hub.organization, hub."user", hub.role, hub.membership, hub.audit_log TO hub_crm_service;
GRANT SELECT ON hub.cron_heartbeat, hub.workflow_run TO hub_crm_service;
SELECT count(*) AS final_ledger_entries FROM hub.crm_delivery_migration;
SELECT current_setting('server_version') AS pg_version;
'@
$runtimeUrl = 'postgresql://hub_crm_runtime:' + $runtimeSecret + '@127.0.0.1:55622/' + $db
$serviceUrl = 'postgresql://hub_crm_service:' + $serviceSecret + '@127.0.0.1:55622/' + $db
$dbLines = @("DATABASE_URL=$runtimeUrl", "DATABASE_SERVICE_URL=$serviceUrl", 'HUB_CRM_REHEARSAL=1')
$webLines = $dbLines + @("NEXT_PUBLIC_SUPABASE_URL=$($api.GetLeftPart('Authority'))", "NEXT_PUBLIC_SUPABASE_ANON_KEY=$($status.ANON_KEY)", "SUPABASE_SERVICE_ROLE_KEY=$($status.SERVICE_ROLE_KEY)", 'APP_URL=http://127.0.0.1:3360')
[IO.File]::WriteAllLines((Join-Path (Get-Location) '.env.local'), $dbLines)
[IO.File]::WriteAllLines((Join-Path (Get-Location) 'apps/web/.env.local'), $webLines)
$bucketUrl = 'http://127.0.0.1:55621/storage/v1/bucket'
try {
  $null = Invoke-WebRequest -UseBasicParsing -Method POST -Uri $bucketUrl -Headers @{ apikey = $status.SERVICE_ROLE_KEY; Authorization = "Bearer $($status.SERVICE_ROLE_KEY)" } -ContentType 'application/json' -Body '{"id":"hub-documents","name":"hub-documents","public":false}'
} catch { throw ('Local bucket HTTP status ' + [int]$_.Exception.Response.StatusCode) }
Write-Output 'local_stack_ready'
