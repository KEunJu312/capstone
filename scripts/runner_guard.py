#!/usr/bin/env python3
"""Pre-job guard for this private repository's production runner."""
import os


def validate_job(env):
    expected = {
        'GITHUB_REPOSITORY': 'KEunJu312/capstone',
        'GITHUB_REF': 'refs/heads/main',
        'GITHUB_JOB': 'deploy',
        'GITHUB_WORKFLOW_REF': 'KEunJu312/capstone/.github/workflows/ci-cd.yml@refs/heads/main',
    }
    if any(env.get(key) != value for key, value in expected.items()):
        raise ValueError('Only the main CI-CD deploy job may use this production runner')
    if env.get('GITHUB_EVENT_NAME') not in ('push', 'workflow_dispatch'):
        raise ValueError('PR and other events are forbidden on this production runner')


if __name__ == '__main__':
    validate_job(os.environ)
    print('Production runner context accepted')
