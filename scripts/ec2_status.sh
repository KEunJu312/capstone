#!/usr/bin/env bash
# Read-only inventory; never prints environment values or application data.
set -eu
printf '\nDisk and memory\n'
df -h /
free -h
printf '\nContainers\n'
docker ps -a --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
printf '\nDocker space\n'
docker system df
printf '\nPersistent mounts\n'
for name in backend frontend db; do
  docker inspect "$name" --format '{{.Name}}{{range .Mounts}} | {{.Type}}:{{.Source}} -> {{.Destination}}{{end}}' || true
done
printf '\nDatabase revision (read only)\n'
docker exec db psql -U postgres -d ourtown -P pager=off -c 'SELECT version_num FROM alembic_version;'
