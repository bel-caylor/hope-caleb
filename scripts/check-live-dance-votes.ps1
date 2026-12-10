$ErrorActionPreference = 'Stop'
$danceApiBase = 'https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev'
$qaArtist = 'Codex QA 20261210 named vote check'
$qaTitle = 'Temporary named-vote verification'
$proxyRoot = Join-Path $PSScriptRoot '..\wedding-planner-proxy'
$cleanupPath = Join-Path $proxyRoot 'dance-qa-cleanup.sql'
function Invoke-DanceCheck($route, $payload) {
  Invoke-RestMethod -TimeoutSec 30 -Headers @{Origin='http://localhost:5173'} -ContentType 'application/json' -Method Post -Uri ($danceApiBase + $route) -Body ($payload | ConvertTo-Json -Depth 5)
}
try {
  $created = Invoke-DanceCheck '/dance-request' @{firstName='CodexQA20261210';lastName='VoteCheckA';style='other';song=@{title=$qaTitle;artist=$qaArtist}}
  $song = $created.songs | Where-Object { $_.artist -eq $qaArtist -and $_.title -eq $qaTitle }
  if (!$song) { throw 'Test song was not created.' }
  $repeated = Invoke-DanceCheck '/dance-vote' @{firstName=' CODEXQA20261210 ';lastName='VOTECHECKA';songId=$song.id;active=$true}
  if (($repeated.songs | Where-Object id -eq $song.id).votes -ne 1) { throw 'Repeated vote counted incorrectly.' }
  $second = Invoke-DanceCheck '/dance-vote' @{firstName='CodexQA20261210';lastName='VoteCheckB';songId=$song.id;active=$true}
  if (($second.songs | Where-Object id -eq $song.id).votes -ne 2) { throw 'Second guest vote counted incorrectly.' }
  $public = Invoke-DanceCheck '/dance-state' @{}
  if ($public.PSObject.Properties.Name -contains 'voters') { throw 'Public state exposes voter names.' }
  $denied = Invoke-WebRequest -SkipHttpErrorCheck -TimeoutSec 15 -ContentType 'application/json' -Method Post -Uri "$danceApiBase/dance-dj-state" -Body '{}'
  if ($denied.StatusCode -ne 403) { throw 'Unauthenticated DJ access was not rejected.' }
  Write-Output 'Passed live checks: repeated vote counts once, second guest counts separately, voter names are private, unauthenticated DJ access is denied.'
} finally {
  # These predicates target only synthetic records created by this test.
  $songFilter = "song_id IN (SELECT id FROM dance_songs WHERE title='Temporary named-vote verification' AND artist='Codex QA 20261210 named vote check')"
  $cleanup = @"
DELETE FROM dance_queue WHERE $songFilter;
DELETE FROM dance_song_status WHERE $songFilter;
DELETE FROM dance_votes WHERE $songFilter;
DELETE FROM dance_requests WHERE $songFilter;
DELETE FROM dance_song_styles WHERE $songFilter;
DELETE FROM dance_songs WHERE title='Temporary named-vote verification' AND artist='Codex QA 20261210 named vote check';
DELETE FROM dance_guest_roles WHERE guest_id IN (SELECT id FROM dance_guests WHERE first_name='CodexQA20261210' AND last_name IN ('VoteCheckA','VoteCheckB'));
DELETE FROM dance_guests WHERE first_name='CodexQA20261210' AND last_name IN ('VoteCheckA','VoteCheckB') AND NOT EXISTS (SELECT 1 FROM dance_votes v WHERE v.guest_id=dance_guests.id) AND NOT EXISTS (SELECT 1 FROM dance_songs s WHERE s.requested_by=dance_guests.id);
"@
  [System.IO.File]::WriteAllText($cleanupPath, $cleanup, [System.Text.UTF8Encoding]::new($false))
  Push-Location $proxyRoot
  try {
    & npx wrangler d1 execute hope-caleb-dance --remote --file=dance-qa-cleanup.sql
    if ($LASTEXITCODE -ne 0) { throw 'Test data cleanup failed. Re-run dance-qa-cleanup.sql.' }
    Remove-Item -LiteralPath $cleanupPath
    Write-Output 'Temporary test song and voter records removed.'
  } finally { Pop-Location }
}
