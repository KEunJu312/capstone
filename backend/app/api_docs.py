"""Expose the opt-in response contract and one Bearer scheme in Swagger."""
from copy import deepcopy
from fastapi.openapi.utils import get_openapi


def install_api_docs(app):
    def openapi():
        if app.openapi_schema:
            return app.openapi_schema
        schema = get_openapi(title=app.title, version=app.version, routes=app.routes)
        for path, methods in schema['paths'].items():
            for method, operation in methods.items():
                if method not in ('get', 'post', 'put', 'patch', 'delete', 'options', 'head'):
                    continue
                operation.setdefault('parameters', []).append({
                    'name': 'X-API-Envelope', 'in': 'header', 'required': False,
                    'description': '1: 통일된 success/status/data 응답. 0: 기존 성공 응답. 204는 본문 없음.',
                    'schema': {'type': 'string', 'enum': ['1', '0'], 'default': '1'}})
                responses = operation.setdefault('responses', {})
                for status, response in list(responses.items()):
                    if not status.startswith('2') or status == '204':
                        continue
                    media = response.get('content', {}).get('application/json')
                    if media is None:
                        continue
                    original = deepcopy(media.get('schema', {}))
                    envelope = {'type': 'object', 'required': ['success','status','request_id','data'],
                        'properties': {'success': {'type':'boolean', 'const':True},
                            'status':{'type':'integer','example':int(status)},
                            'request_id':{'type':'string'},'data':original}}
                    media['schema'] = {'oneOf':[envelope, original]} if original else envelope
                    response['description'] += ' (X-API-Envelope=1이면 data에 기존 응답 포함)'
                    if path == '/admin/api-metrics':
                        media['example'] = {'success':True,'status':200,'request_id':'example-request-id',
                            'data':{'total':10,'success':8,'failure':2,'success_rate':0.8,
                                'failure_rate':0.2,'scope':'current_process_since_start',
                                'endpoints':[{'method':'GET','route':'/regions','total':8,
                                    'success':8,'failure':0,'success_rate':1.0,'failure_rate':0.0},
                                    {'method':'GET','route':'/admin/api-metrics','total':2,
                                     'success':0,'failure':2,'success_rate':0.0,'failure_rate':1.0}],
                                'requests':[{'method':'GET','route':'/regions','status':200,'count':8},
                                            {'method':'GET','route':'/admin/api-metrics','status':401,'count':2}]}}

                for status, message in ((400,'요청을 처리할 수 없습니다.'),(401,'로그인 인증이 필요합니다.'),
                        (403,'관리자 권한이 없습니다.'),(404,'대상을 찾을 수 없습니다.'),(409,'요청이 기존 데이터와 충돌합니다.'),
                        (422,'입력값을 확인해 주세요.'),(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'),(500,'서버 오류가 발생했습니다.'),
                        (502,'외부 인증 제공자의 응답을 확인할 수 없습니다.'),(503,'서비스 설정이 준비되지 않았습니다.')):
                    responses[str(status)] = {'description':message,
                        'content':{'application/json':{'schema':{
                            'type':'object', 'required':['success','status','message','request_id'],
                            'properties':{'success':{'type':'boolean','const':False},
                                'status':{'type':'integer'},'message':{'type':'string'},
                                'request_id':{'type':'string'},'detail':{}}},
                            'example':{'success':False,'status':status,'message':message,
                                       'request_id':'example-request-id'}}}}
        app.openapi_schema = schema
        return schema
    app.openapi = openapi
