#!/usr/bin/env python3
"""Build a reviewable XLSX from real pytest/Jest results and unrun browser specs.

Requires openpyxl (tooling only, not an application dependency).
Raw output stays outside the repository; the saved JSON contains no captured logs.
"""
import argparse
import ast
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import quote
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.table import Table, TableStyleInfo

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / 'docs/testing/catalog/latest_results.json'
OUTPUT = ROOT / 'docs/testing/테스트_목록_및_실행결과.xlsx'
KST = ZoneInfo('Asia/Seoul')
CATEGORIES = ('백엔드', '프론트엔드', '통합', '시스템')
PREFIX = dict(zip(CATEGORIES, ('BE', 'FE', 'IT', 'SY')))
HEADERS = ['테스트 ID', '기능', '테스트 수준', '테스트명 / 시나리오', '사전조건', '실행 방법',
           '기대 결과', '검증 내용(소스 기준)', '결과', '실행 시각(KST)', '소요 시간(초)', '소스 위치', '비고']
COLORS = {'통과':'DCFCE7', '실패':'FEE2E2', '건너뜀':'FEF3C7', '미실행':'E5E7EB', '계획':'DBEAFE'}


def source_fingerprint():
    paths = []
    for directory in ('backend/app', 'backend/tests', 'backend/alembic', 'frontend/app',
                      'frontend/e2e', 'frontend/cypress', 'scripts'):
        paths.extend(p for p in (ROOT/directory).rglob('*')
                     if p.is_file() and p.suffix in ('.py','.sh','.js','.mjs','.cjs','.ts','.tsx','.json','.sql','.css'))
    for pattern in ('package*.json','docker-compose.yml','.github/*.yaml','.github/workflows/*.yml','.github/workflows/*.yaml','backend/requirements*.txt','backend/Dockerfile',
                    'backend/pytest.ini','frontend/proxy.ts','frontend/security-policy.ts','frontend/playwright*.config.ts','frontend/package*.json','frontend/tsconfig*.json',
                    'frontend/next.config.*','frontend/jest*','frontend/Dockerfile','docker/*/Dockerfile','.github/dependabot.yml'):
        paths.extend(p for p in ROOT.glob(pattern) if p.is_file())
    digest = hashlib.sha256()
    for path in sorted(set(paths)):
        digest.update(path.relative_to(ROOT).as_posix().encode()+b'\0'+path.read_bytes()+b'\0')
    return digest.hexdigest()


def feature(name):
    value = name.lower()
    for words, label in [
        (('withdraw','탈퇴'),'회원 탈퇴'), (('oauth','social','provider','state_','소셜'),'소셜 인증'),
        (('idempot','purchase','coupon','product','deduct','redemption','overspend','상점','쿠폰','교환'),'포인트·쿠폰'),
        (('metrics','envelope','error_contract','로깅'),'API 응답·로그'),
        (('news','뉴스'),'뉴스 수집'), (('migration','schema'),'DB 스키마'),
        (('password','token','admin_dependency','signup','email','로그인','가입','인증 페이지'),'회원·인증'),
        (('volunteer','activity','activities','지역 참여'),'지역 활동'), (('mission','미션'),'데일리 미션'),
        (('post','comment','community','게시','동네 소식'),'게시판'), (('dragon','마스코트'),'마스코트'),
        (('search','검색'),'검색'), (('upload','image','파일'),'업로드'),
        (('navigation','home','내비','알림','홈'),'홈·내비게이션')]:
        if any(word in value for word in words):
            return label
    return '공통 동작'


def case_id(category, path, name):
    return PREFIX[category]+'-'+hashlib.sha256((path+'::'+name).encode()).hexdigest()[:10].upper()


def python_source(classname, name):
    parts = classname.split('.')
    while parts:
        path = next((base/('/'.join(parts)+'.py') for base in (ROOT/'backend', ROOT)
                     if (base/('/'.join(parts)+'.py')).is_file()), None)
        if path is not None:
            break
        parts.pop()
    else:
        raise ValueError('Cannot resolve pytest source: '+classname)
    tree = ast.parse(path.read_text(encoding='utf-8'))
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == name.split('[')[0]:
            checks = [ast.unparse(n.test) for n in ast.walk(node) if isinstance(n,ast.Assert)]
            return path.relative_to(ROOT).as_posix(), node.lineno, '\n'.join(checks)[:1800]
    raise ValueError('Cannot resolve test function: '+name)


def record(path, name, category, level, command, status, at='', seconds=None, line=1, checks='', note=''):
    return dict(id=case_id(category,path,name), path=path, name=name, category=category,
                level=level, command=command, status=status, at=at, seconds=seconds,
                line=line, checks=checks, note=note)


def pytest_cases(report):
    cases=[]
    tree=ET.parse(report)
    for suite in tree.getroot().iter('testsuite'):
        stamp=suite.get('timestamp')
        when=datetime.fromisoformat(stamp) if stamp else datetime.now(timezone.utc)
        if when.tzinfo is None: when=when.replace(tzinfo=timezone.utc)
        at=when.astimezone(KST).strftime('%Y-%m-%d %H:%M:%S')
        for test in suite.findall('testcase'):
            name=test.attrib['name']
            path,line,checks=python_source(test.attrib['classname'],name)
            if path.startswith('scripts/tests/'): category,level='시스템','운영 자동화(모의 CLI)'
            elif '/tests/unit/' in path: category,level='백엔드','단위'
            elif path.endswith(('test_issue_regressions.py', 'test_feedback_regressions.py',
                                'test_account_support_flow.py', 'test_withdrawal_flow.py',
                                'test_post_images_and_passwords.py')): category,level='백엔드','회귀(SQLite·API)'
            elif '/tests/system/' in path: category,level='시스템','업무 흐름(API·DB)'
            elif '/tests/integration/' in path: category,level='통합','API·PostgreSQL'
            elif path.endswith('test_api_smoke.py'): category,level='통합','실행 서버 스모크'
            elif '/tests/test_' in path: category,level='통합','격리 SQLite·API 계약'
            else: raise ValueError('Unclassified test: '+path)
            state='실패' if test.find('failure') is not None or test.find('error') is not None else (
                '건너뜀' if test.find('skipped') is not None else '통과')
            command='python scripts/run_backend_tests.py '+path+' -q'
            if path.startswith('scripts/tests/'):
                command='python -m unittest '+path.removesuffix('.py').replace('/', '.')+' -v'
            if path.endswith('test_api_smoke.py'):
                command='cd backend && TEST_API_BASE_URL=http://127.0.0.1:8000 venv/bin/python -m pytest tests/test_api_smoke.py -q'
            cases.append(record(path,name,category,level,command,state,at,float(test.get('time','0')),
                                line,checks,('Linux unittest 실행 근거; 외부 CLI 모의. 원문 로그 미포함.'
                                    if path.startswith('scripts/tests/') else 'pytest 실행 근거. 실패 로그·입력 원문은 저장하지 않음.')))
    if not cases: raise ValueError('Empty pytest report: '+str(report))
    return cases


def jest_cases(report):
    result=json.loads(report.read_text(encoding='utf-8'))
    cases=[]
    for suite in result['testResults']:
        path=Path(suite['name']).resolve().relative_to(ROOT).as_posix()
        text=(ROOT/path).read_text(encoding='utf-8')
        at=datetime.fromtimestamp(suite['startTime']/1000,timezone.utc).astimezone(KST).strftime('%Y-%m-%d %H:%M:%S')
        for test in suite['assertionResults']:
            title=test.get('title',test['fullName'])
            offset=text.find(title)
            line=text.count('\n',0,offset)+1 if offset>=0 else None
            state={'passed':'통과','failed':'실패','pending':'건너뜀','todo':'건너뜀','disabled':'건너뜀'}.get(test['status'])
            if state is None: raise ValueError('Unknown Jest status: '+test['status'])
            cases.append(record(path,test['fullName'],'프론트엔드','컴포넌트·Jest',
                'cd frontend && npm test -- --config jest.config.mjs --runTestsByPath '+path.removeprefix('frontend/'),
                state,at,(test.get('duration') or 0)/1000,line,
                'Jest expect/assertion: 테스트명에 명시된 화면·요청·상태 변화를 검증',
                'DOM·API 모의 응답. 실제 OAuth 제공자나 운영 서버 검증이 아님.'))
    if not cases or len(cases)!=result['numTotalTests']:
        raise ValueError('Jest report total does not match collected assertions')
    return cases


def playwright_cases(report):
    result = json.loads(report.read_text(encoding='utf-8'))
    cases = []
    def visit(suite):
        for spec in suite.get('specs', []):
            path = (Path(result['config']['rootDir']) / spec['file']).resolve().relative_to(ROOT).as_posix()
            if not path.startswith('frontend/e2e/tests/'):
                raise ValueError('Unexpected browser test path')
            for test in spec['tests']:
                attempts = test.get('results', [])
                passed = test.get('status') == 'expected' and test.get('expectedStatus') == 'passed' and len(attempts) == 1 and attempts[0]['status'] == 'passed'
                state = '통과' if passed else '미실행' if test.get('status') == 'skipped' else '실패'
                cases.append(record(path, spec['title'], '시스템', '로컬 production Chromium',
                    'cd frontend && npx playwright test ' + Path(path).name + ' --config playwright.config.ts', state,
                    at=result['stats']['startTime'], seconds=sum(a.get('duration', 0) for a in attempts)/1000,
                    line=spec['line'], checks='실행 케이스: ' + spec['title'],
                    note='실제 Chromium·로컬 production build. API 모의 응답 포함. 외부 제공자/운영 사이트는 검증하지 않음.'))
        for child in suite.get('suites', []):
            visit(child)
    for suite in result['suites']:
        visit(suite)
    if not cases:
        raise ValueError('Empty Playwright report')
    return cases


def browser_cases():
    cases=[]
    # Only literal test/it declarations; excludes regex .test() and browser helpers.
    pattern=re.compile(r'(?<![\w.])(?:test|it)\(\s*([\'"])(.*?)\1',re.S)
    paths=sorted((ROOT/'frontend/e2e/tests').glob('*.spec.ts'))+sorted((ROOT/'frontend/cypress/e2e').glob('*.cy.js'))
    for path in paths:
        relative=path.relative_to(ROOT).as_posix()
        text=path.read_text(encoding='utf-8')
        for match in pattern.finditer(text):
            name=match.group(2)
            cypress='/cypress/' in relative
            category='프론트엔드' if cypress else ('통합' if name.startswith('invalid login') else '시스템')
            command='cd frontend && npm run test:e2e' if cypress else 'frontend/e2e/run-e2e.ps1'+(
                ' -PresentationFlows' if path.name=='presentation-flows.spec.ts' else '')
            cases.append(record(relative,name,category,'Cypress 브라우저 회귀' if cypress else 'Playwright 브라우저',
                command,'미실행',line=text.count('\n',0,match.start())+1,
                checks='시나리오에 명시된 브라우저·서비스 결과 검증',
                note='소스에 존재하나 이번 실행하지 않음. 브라우저·테스트 계정·서버/키 설정 필요. 모의 API 사용 여부는 소스 확인.'))
    return cases


def text_cell(cell, value):
    cell.value=value
    if isinstance(value,str): cell.data_type='s'  # A test title must not become an Excel formula.
    cell.alignment=Alignment(vertical='top',wrap_text=True)


def table_sheet(wb, title, cases, commit, generated_at):
    ws=wb.create_sheet(title)
    ws.append([title+' 테스트 목록'])
    ws.merge_cells(start_row=1,start_column=1,end_row=1,end_column=len(HEADERS))
    ws.append([f'생성 {generated_at} · 상태는 실행 근거 기준 · 미실행/계획을 통과로 간주하지 않음'])
    ws.merge_cells(start_row=2,start_column=1,end_row=2,end_column=len(HEADERS))
    ws.append(HEADERS)
    widths=[19,18,24,66,48,75,56,85,14,24,16,65,70]
    for index,width in enumerate(widths,1): ws.column_dimensions[ws.cell(3,index).column_letter].width=width
    for case in cases:
        is_browser='브라우저' in case['level'] or 'Cypress' in case['level']
        precondition=('브라우저·서버·테스트 계정·실행 옵션 준비' if is_browser else
            'Node 의존성 설치, Jest DOM/API 모의 환경' if case['category']=='프론트엔드' else
            'Python 의존성 및 backend/.env; DB 테스트는 개발 PostgreSQL ourtown 사용')
        expectation='테스트 시나리오 및 검증 내용의 조건을 모두 만족'
        if case['status']=='계획': precondition=case['note'];expectation=case['checks']
        row=[case['id'],feature(case['path']+' '+case['name']),case['level'],case['name'],precondition,
             case['command'],expectation,case['checks'],case['status'],case['at'],case['seconds'],
             case['path']+(':'+str(case['line']) if case['line'] else ''),case['note']]
        ws.append(row)
        for cell,value in zip(ws[ws.max_row],row): text_cell(cell,value)
        ws.cell(ws.max_row,9).fill=PatternFill('solid',fgColor=COLORS[case['status']])
        if case['path']:
            cell=ws.cell(ws.max_row,12)
            cell.hyperlink=f'https://github.com/KEunJu312/capstone/blob/{commit}/{quote(case["path"],safe="/")}'
            if case['line']: cell.hyperlink=cell.hyperlink.target+'#L'+str(case['line'])
            cell.font=Font(color='2563EB',underline='single')
        ws.cell(ws.max_row,11).number_format='0.000'
        ws.row_dimensions[ws.max_row].height=65
    ws.freeze_panes='C4'
    ws.sheet_view.zoomScale=75
    ws.print_title_rows='1:3'
    ws.page_setup.orientation='landscape'
    ws.page_setup.paperSize=ws.PAPERSIZE_A3
    ws.page_setup.fitToWidth=1
    ws.page_setup.fitToHeight=0
    ws.sheet_properties.pageSetUpPr.fitToPage=True
    if cases:
        table=Table(displayName='Cases'+str(len(wb.worksheets)),ref=f'A3:M{ws.max_row}')
        table.tableStyleInfo=TableStyleInfo(name='TableStyleMedium2',showRowStripes=True)
        ws.add_table(table)
    return ws


def planned_cases():
    titles=[
        ('실제 네이버 신규·기존 계정 로그인','제공자 동의 후 가입/코드 교환·state·만료·거절 동작 확인'),
        ('실제 카카오 신규·기존 계정 로그인','제공자 동의 후 가입/코드 교환·state·만료·거절 동작 확인'),
        ('EC2 HTTPS·콜백·인증 쿠키 연동','올바른 공개 URL·등록 콜백에서 Secure/HttpOnly 쿠키로 인증 성공'),
        ('PWA 인증 데이터 캐시 제외','오프라인·로그아웃·다른 사용자 로그인 시 이전 개인정보 응답을 재사용하지 않음'),
        ('운영 PostgreSQL 백업·복구','개발 DB의 22개 테이블 건수·외래키 개수 복원 비교는 완료. 운영 복제 DB의 로그인·핵심 업무 흐름은 별도 검증'),
        ('운영 DB 과거 마이그레이션 이력','운영 복제 DB에서 현재 버전부터 안전하게 적용, 사용자 데이터 보존'),
        ('실제 POS 클라이언트 재전송','동일 Idempotency-Key 재전송 시 한 번만 차감하고 다른 금액은 409')]
    return [record('',title,'시스템','향후 수동·운영 검증','담당자와 검증 환경을 정한 뒤 실행','계획',
                   checks=expected,note='외부 제공자/운영 복제 환경 또는 PWA·POS 연동 준비 필요') for title,expected in titles]


def export(snapshot, output):
    fresh=snapshot['application_fingerprint']==source_fingerprint()
    cases=[dict(case) for case in snapshot['cases']]
    if not fresh:
        for case in cases:
            case.update(status='미실행',at='',seconds=None,note='애플리케이션/테스트 소스 변경: 이전 실행 결과의 재검증 필요')
    # Include newly added source cases even when the user explicitly skips execution.
    known = {(case['path'], case['name'].split('[')[0]) for case in cases}
    for path in sorted([*(ROOT/'backend/tests').rglob('test_*.py'), *(ROOT/'scripts/tests').rglob('test_*.py')]):
        relative = path.relative_to(ROOT).as_posix()
        for node in ast.walk(ast.parse(path.read_text(encoding='utf-8-sig'))):
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) or not node.name.startswith('test_'):
                continue
            if (relative, node.name) in known:
                continue
            category = '시스템' if relative.startswith('scripts/tests/') or '/system/' in relative else '통합' if '/integration/' in relative else '백엔드'
            checks = '\n'.join(ast.unparse(n.test) for n in ast.walk(node) if isinstance(n, ast.Assert))[:1800]
            cases.append(record(relative, node.name, category, '소스 목록·미실행',
                ('python -m pytest ' + relative + ' -q' if relative.startswith('scripts/tests/')
                 else 'cd backend && python -m pytest ' + relative.removeprefix('backend/') + ' -q'),
                '미실행', line=node.lineno, checks=checks or '테스트 소스의 assertion 참고',
                note='소스만 수집. 이번 실행 범위에 포함하지 않아 미실행으로 기록.'))
    executed_ids = {case['id'] for case in cases}
    cases += [case for case in browser_cases() if case['id'] not in executed_ids]
    ids=[case['id'] for case in cases]
    if len(ids)!=len(set(ids)): raise ValueError('Duplicate test IDs detected')
    generated=datetime.now(KST).strftime('%Y-%m-%d %H:%M:%S KST')
    wb=Workbook();ws=wb.active;ws.title='요약'
    rows=[['테스트 목록 및 실행 결과'],['생성 시각',generated],['검증 커밋',snapshot['tested_commit']],
          ['코드 지문 일치', '예' if fresh else '아니오: 이전 결과를 미실행으로 전환'],
          ['집계 규칙','네 영역은 중복 없이 분류. 향후 계획은 별도 집계.'],
          ['구분','전체','통과','실패','건너뜀','미실행']]
    for category in CATEGORIES:
        states=Counter(c['status'] for c in cases if c['category']==category)
        rows.append([category,sum(states.values()),states['통과'],states['실패'],states['건너뜀'],states['미실행']])
    totals=Counter(c['status'] for c in cases)
    rows.extend([['합계',len(cases),totals['통과'],totals['실패'],totals['건너뜀'],totals['미실행']],
                 ['향후 계획',len(planned_cases()),'위 합계에 포함하지 않음'],
                 ['백엔드','보안 단위 + SQLite 회귀'],['프론트엔드','Jest 컴포넌트 + 미실행 Cypress'],
                 ['통합','API·PostgreSQL + 서버 스모크 + 미실행 브라우저 로그인'],
                 ['시스템','API 업무 흐름 + 미실행 전체 브라우저 업무 흐름'],
                 ['주의','모의 OAuth와 실제 제공자 검증은 다름. CLI 테스트 결과는 Swagger 호출 통계와 다름.'],
                 ['재생성','python scripts/export_test_catalog.py (openpyxl 필요)'],
                 ['근거 파일','docs/testing/catalog/latest_results.json; 비밀값·실패 로그 원문 미포함']])
    for row in rows: ws.append(row)
    for row in ws:
        for cell in row: text_cell(cell,cell.value)
    for column,width in zip('ABCDEF',[27,62,32,16,16,18]): ws.column_dimensions[column].width=width
    ws.freeze_panes='B7'
    chart=BarChart();chart.title='영역별 실행 상태';chart.y_axis.title='건수'
    chart.add_data(Reference(ws,min_col=3,max_col=6,min_row=6,max_row=10),titles_from_data=True)
    chart.set_categories(Reference(ws,min_col=1,min_row=7,max_row=10));chart.width=22;chart.height=11
    ws.add_chart(chart,'H3')
    for category in CATEGORIES:
        table_sheet(wb,category,sorted((c for c in cases if c['category']==category),key=lambda c:(c['path'],c['name'])),snapshot['tested_commit'],generated)
    table_sheet(wb,'향후테스트',planned_cases(),snapshot['tested_commit'],generated)
    evidence=wb.create_sheet('실행기록')
    evidence.append(['검증 시각(KST)','러너','입력 보고서','실행 건수','정제된 근거'])
    for run in snapshot['runs']:
        evidence.append([run.get('observed_at', snapshot['observed_at']),run['runner'],run['report'],run['count'],run.get('note', 'latest_results.json; 로그 원문·자격증명 미포함')])
    evidence.append([generated,'목록 수집','브라우저 테스트 소스',len(browser_cases()),'목록만 수집: 이번 실행하지 않음'])
    for col,width in zip('ABCDE',[28,24,35,18,75]): evidence.column_dimensions[col].width=width
    evidence.freeze_panes='A2';evidence.auto_filter.ref=evidence.dimensions
    for sheet in wb:
        header_row=3 if sheet.title in (*CATEGORIES,'향후테스트') else (6 if sheet.title=='요약' else 1)
        for cell in sheet[header_row]:
            cell.fill=PatternFill('solid',fgColor='1E3A5F');cell.font=Font(color='FFFFFF',bold=True)
        sheet.row_dimensions[header_row].height=30
        if sheet.title not in ('요약','실행기록'):
            sheet['A1'].font=Font(size=18,bold=True,color='1E3A5F')
    output.parent.mkdir(parents=True,exist_ok=True);wb.save(output)
    print(json.dumps({'file':str(output),'source_cases':len(cases),'status':dict(totals),
                      'planned':len(planned_cases()),'code_matches_evidence':fresh},ensure_ascii=False))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--capture-source',type=Path,help='Capture code identity BEFORE running tests, then exit')
    parser.add_argument('--run-manifest',type=Path,help='Source capture for importing new reports')
    parser.add_argument('--pytest-report',type=Path,action='append',default=[])
    parser.add_argument('--jest-report',type=Path)
    parser.add_argument('--playwright-report',type=Path)
    parser.add_argument('--snapshot',type=Path,default=SNAPSHOT)
    parser.add_argument('--output',type=Path,default=OUTPUT)
    args=parser.parse_args()
    if args.capture_source:
        manifest={'application_fingerprint':source_fingerprint(),
                  'commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
                  'captured_at':datetime.now(timezone.utc).isoformat()}
        args.capture_source.parent.mkdir(parents=True,exist_ok=True)
        args.capture_source.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
        print('Pre-run source manifest saved: '+str(args.capture_source))
        return
    if args.pytest_report or args.jest_report or args.playwright_report:
        if not args.run_manifest:
            parser.error('New reports require --run-manifest captured before their execution')
        manifest=json.loads(args.run_manifest.read_text(encoding='utf-8'))
        if manifest['application_fingerprint']!=source_fingerprint():
            raise ValueError('Code changed during/after the run: do not import results as current')
        started=datetime.fromisoformat(manifest['captured_at']).timestamp()
        for report in args.pytest_report:
            stamps=[suite.get('timestamp') for suite in ET.parse(report).getroot().iter('testsuite')]
            if not stamps or not all(stamps): raise ValueError('Missing pytest execution timestamps')
            for stamp in stamps:
                when=datetime.fromisoformat(stamp)
                if when.tzinfo is None: when=when.replace(tzinfo=timezone.utc)
                if when.timestamp()<started-1: raise ValueError('Report predates source capture: '+str(report))
        if args.jest_report:
            result=json.loads(args.jest_report.read_text(encoding='utf-8'))
            if not result.get('testResults') or min(s['startTime'] for s in result['testResults'])/1000<started-1:
                raise ValueError('Jest report predates source capture')
        if args.playwright_report:
            browser = json.loads(args.playwright_report.read_text(encoding='utf-8'))
            if datetime.fromisoformat(browser['stats']['startTime'].replace('Z', '+00:00')).timestamp() < started - 1:
                raise ValueError('Playwright report predates source capture')
        cases=[];runs=[]
        for report in args.pytest_report:
            imported=pytest_cases(report);cases+=imported
            runner='unittest (Linux)' if all(case['path'].startswith('scripts/tests/') for case in imported) else 'pytest'
            runs.append({'runner':runner,'report':report.name,'count':len(imported)})
        if args.jest_report:
            imported=jest_cases(args.jest_report);cases+=imported
            runs.append({'runner':'Jest','report':args.jest_report.name,'count':len(imported)})
        if args.playwright_report:
            imported=playwright_cases(args.playwright_report);cases+=imported
            runs.append({'runner':'Playwright Chromium','report':args.playwright_report.name,'count':len(imported)})
        if len({case['id'] for case in cases}) != len(cases):
            raise ValueError('Duplicate input reports; saved evidence was not replaced')
        snapshot={'schema_version':1,'tested_commit':manifest['commit'],
                  'application_fingerprint':source_fingerprint(),'run_started_at':manifest['captured_at'],'observed_at':datetime.now(KST).strftime('%Y-%m-%d %H:%M:%S'),
                  'runs':runs,'cases':cases}
        args.snapshot.parent.mkdir(parents=True,exist_ok=True)
        args.snapshot.write_text(json.dumps(snapshot,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    else:
        snapshot=json.loads(args.snapshot.read_text(encoding='utf-8'))
    export(snapshot,args.output)


if __name__=='__main__':
    main()
