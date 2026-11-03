#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /home/ubuntu/actions-runner
test ! -f .runner || { echo 'Runner is already registered; nothing changed.'; exit 1; }
test -x /usr/local/lib/capstone/runner-guard.sh
read -r -s -p 'Paste the GitHub runner registration token (hidden): ' runner_token
printf '\n'
test -n "$runner_token"
trap 'unset runner_token' EXIT
./config.sh --unattended --url https://github.com/KEunJu312/capstone \
  --token "$runner_token" --name moyeoyong-ec2 --labels moyeoyong-production --work _work
unset runner_token
printf '\nACTIONS_RUNNER_HOOK_JOB_STARTED=/usr/local/lib/capstone/runner-guard.sh\n' >> .env
sudo ./svc.sh install ubuntu
sudo ./svc.sh start
sudo ./svc.sh status
echo 'Runner registered. Keep DEPLOY_ENABLED=false until disk space and the first release are checked.'
