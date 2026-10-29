# EC2 자동 백업 설치

아직 서버/S3에 적용하지 않은 준비 파일이다. 실제 S3 업로드와 복원 검증 후에 타이머를 켠다.

## S3 및 IAM

- EC2와 같은 리전의 전용 범용 S3 버킷을 생성한다. 퍼블릭 액세스 전체 차단, ACL 비활성화, 기본 암호화 SSE-S3를 유지한다. 스크립트는 SSE-S3를 명시한다(KMS 전용 버킷에는 별도 조정 필요).
- 버전 관리 권장. capstone/ec2/ 접두사에 현재 객체 30일 만료, 이전 버전 30일 만료, 미완료 멀티파트 업로드 7일 정리 수명주기를 설정한다. 보존 기간은 운영 요구에 맞게 결정한다. 스크립트는 S3 객체 삭제 권한을 갖지 않는다.
- backup-iam-policy.example.json의 REPLACE_BUCKET을 실제 버킷명으로 바꾼 정책을 EC2 인스턴스 역할에 추가한다. 기존 SSM 역할을 교체하지 않는다. AWS 장기 액세스 키는 저장하지 않는다. 버킷 접두사를 바꾸면 정책도 맞춘다.
- AWS CLI v2 설치 필요. 업로드/보관 요청 비용이 발생한다.

## 설치 (S3와 역할 준비 후)

아래 SOURCE는 새 스크립트가 포함된 체크아웃 경로로 지정한다. 실행 중인 배포 폴더에 git pull하지 않는다.

```bash
sudo install -d -m 700 /opt/capstone-backup
sudo install -m 700 "$SOURCE/scripts/backup_ec2.py" /opt/capstone-backup/backup_ec2.py
sudo install -m 600 "$SOURCE/deploy/backup.env.example" /etc/capstone-backup.env
sudo install -m 644 "$SOURCE/deploy/capstone-backup.service" /etc/systemd/system/
sudo install -m 644 "$SOURCE/deploy/capstone-backup.timer" /etc/systemd/system/
```

/etc/capstone-backup.env의 버킷/리전/경로를 실제 값으로 수정한다. 기본 경로는 현재 EC2 기준이다. 중복 실행은 flock으로 차단한다. 여유 공간 2GB 미만이면 삭제 없이 실패하며 큰 자료의 전체 백업 공간을 보장하는 검사는 아니다. 로컬 자료 및 DB 덤프 크기에 맞춰 용량을 관리한다. 성공적으로 S3 확인된 로컬 백업만 최신 3개 보존, 수동 백업과 업로드 실패 백업은 삭제하지 않는다. 실패 백업은 계속 쌓일 수 있으므로 실패 로그/디스크 확인이 필요하다.

```bash
sudo systemctl daemon-reload
sudo systemctl start capstone-backup.service
sudo systemctl status capstone-backup.service --no-pager
sudo journalctl -u capstone-backup.service -n 30 --no-pager
```

S3 객체 확인 후 내려받아 SHA-256 및 tar 목록을 확인하고, database.dump를 별도 검증 DB로 복원해 버전/건수를 확인한다. 저장된 파일은 home/ubuntu/... 경로이므로 운영 경로에 바로 풀지 말고 임시 디렉터리로 추출한다. 정상 복원 후 타이머 활성화:

```bash
sudo systemctl enable --now capstone-backup.timer
sudo systemctl list-timers capstone-backup.timer
```

매일 한국시간 04:00부터 최대 5분 지연 후 실행. Persistent=true라 놓친 실행이 활성화 직후 수행될 수 있다. 실패 시 systemd 실패 상태와 journal에 남지만 외부 알림은 아직 없다.

## 검증 범위와 한계

DB 덤프는 PostgreSQL 일관된 스냅샷이며 pg_restore --list로 읽을 수 있는지 검사한다(실제 복원 성공 보장은 아님). 파일은 그 뒤 온라인 복사하므로 DB/파일 전체가 동일 시점의 원자적 스냅샷은 아니다. tar가 파일 변경을 감지하면 실패 처리한다. 배포 전에는 이전처럼 쓰기를 중지한 최종 백업을 별도로 수행한다.

아카이브에는 DB·uploads·private·경로 manifest만 포함하며 환경변수/인증 키는 포함하지 않는다. 시스템 전체 복구에는 별도 안전한 설정/키 보관이 필요하다. 전화번호/개인 자료가 포함될 수 있으므로 버킷은 비공개로 유지한다. S3 업로드에 SHA256 체크섬을 요청하고 HEAD로 크기 및 저장한 해시 메타데이터를 확인한다. HEAD 확인은 다운로드 후 실제 내용 해시/복원 검사와 다르다.

검증 컨테이너와 AWS 명령을 모의 처리한 안전성 테스트는 scripts/tests/test_backup_ec2.py. 실제 EC2/S3 업로드, 예약 실행, 다운로드 복원은 별도 현장 검증 전까지 미실행이다.
