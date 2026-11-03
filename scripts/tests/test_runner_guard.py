import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('guard', Path(__file__).resolve().parents[1] / 'runner_guard.py')
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class ProductionRunnerGuard(unittest.TestCase):
    def environment(self):
        return {'GITHUB_REPOSITORY': 'KEunJu312/capstone', 'GITHUB_REF': 'refs/heads/main',
                'GITHUB_JOB': 'deploy', 'GITHUB_EVENT_NAME': 'push',
                'GITHUB_WORKFLOW_REF': 'KEunJu312/capstone/.github/workflows/ci-cd.yml@refs/heads/main'}

    def test_main_push_and_manual_deploy_are_accepted(self):
        for event in ('push', 'workflow_dispatch'):
            guard.validate_job(self.environment() | {'GITHUB_EVENT_NAME': event})

    def test_pr_branches_other_jobs_repositories_and_workflows_are_rejected(self):
        for key, value in [('GITHUB_EVENT_NAME', 'pull_request'), ('GITHUB_REF', 'refs/pull/1/merge'),
                           ('GITHUB_REF', 'refs/heads/feature'), ('GITHUB_JOB', 'backend'),
                           ('GITHUB_REPOSITORY', 'other/capstone'), ('GITHUB_WORKFLOW_REF', 'other.yml')]:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                guard.validate_job(self.environment() | {key: value})

    def test_missing_runner_context_fails_closed(self):
        for key in self.environment():
            env = self.environment(); env.pop(key)
            with self.subTest(key=key), self.assertRaises(ValueError):
                guard.validate_job(env)
