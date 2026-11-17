from datetime import timedelta
import pytest
from tests.integration.test_activity_reports import report_setup  # noqa: F401
from tests.integration.test_activity_time_rewards import timed  # noqa: F401


@pytest.mark.parametrize('phase,start,end,status,capacity,expected', [
    ('UPCOMING', 1, 2, 'RECRUITING', 0, True),
    ('RECRUITING', -1, 1, 'RECRUITING', 0, True),
    ('RECRUITING', 1, 2, 'RECRUITING', 0, False),
    ('RECRUITING', -1, 1, 'RECRUITMENT_CLOSED', 0, False),
    ('CLOSED', -1, 1, 'RECRUITMENT_CLOSED', 0, True),
    ('CLOSED', -1, 1, 'RECRUITING', 1, True),
    ('CLOSED', -1, 1, 'RECRUITING', 0, False),
    ('CLOSED', -2, -1, 'RECRUITMENT_CLOSED', 0, False),
    ('ENDED', -2, -1, 'RECRUITING', 0, True),
    ('ENDED', -1, 1, 'COMPLETED', 0, True),
    ('ENDED', -1, 1, 'RECRUITMENT_CLOSED', 0, False),
])
def test_activity_status_filters_before_pagination(client, db_session, timed, phase, start, end, status, capacity, expected):
    _, _, _, vol, clock = timed
    vol.title = f'filter-case-{vol.id}'
    vol.start_date = clock[0] + timedelta(days=start)
    vol.end_date = clock[0] + timedelta(days=end)
    vol.status = status
    vol.capacity = capacity
    db_session.commit()
    response = client.get('/volunteers', params={'phase': phase, 'search': vol.title, 'limit': 1})
    assert response.status_code == 200
    data = response.json()
    assert data['total_count'] == int(expected)
    assert [item['id'] for item in data['items']] == ([vol.id] if expected else [])


def test_invalid_status_filters(client):
    assert client.get('/volunteers?phase=INVALID').status_code == 422
    assert client.get('/posts?issue_status=INVALID').status_code == 422
