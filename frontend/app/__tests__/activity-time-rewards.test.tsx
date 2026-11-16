import { fireEvent, screen, waitFor } from '@testing-library/react';
import ActivityRewardApproval from '../components/ActivityRewardApproval';
import ActivityCertificationForm from '../components/ActivityCertificationForm';
import { pointsForMinutes } from '../lib/activity-rewards';
import { accountRequest } from '../lib/api';
import { renderWithToast } from '../testUtils';

jest.mock('../lib/api',()=>({accountRequest:jest.fn()}));
beforeEach(()=>jest.mocked(accountRequest).mockReset());

it.each([[29,0],[30,50],[119,50],[120,100],[239,100],[240,150],[480,150]])('시간 %s분 지급 안내 %sP', (minutes,points)=>expect(pointsForMinutes(minutes)).toBe(points));

it('소규모 활동은 주최자를 포함한 예산과 검토 내용을 확인하여 승인한다', async()=>{
 const saved=jest.fn();jest.mocked(accountRequest).mockResolvedValue({});
 renderWithToast(<ActivityRewardApproval activity={{id:9,title:'두 명의 활동',capacity:1,expected_minutes:120}} onClose={jest.fn()} onApproved={saved}/>);
 expect(screen.getByText(/승인 예산 200P/)).toBeVisible();
 const approve=screen.getByRole('button',{name:'지급 대상으로 승인'});expect(approve).toBeDisabled();
 fireEvent.change(screen.getByRole('textbox'),{target:{value:'골목 환경 개선'}});
 screen.getAllByRole('checkbox').forEach(checkbox=>fireEvent.click(checkbox));fireEvent.click(approve);
 await waitFor(()=>expect(saved).toHaveBeenCalledTimes(1));
 const payload=JSON.parse(String(jest.mocked(accountRequest).mock.calls[0][1]?.body));
 expect(payload).toEqual({expected_minutes:120,review_note:'골목 환경 개선',public_benefit_confirmed:true,safety_confirmed:true,budget_confirmed:true});
});

it('시간 보고서 수정은 저장된 한국 시간을 복원하고 휴게시간을 함께 전송한다',async()=>{
 const saved=jest.fn();jest.mocked(accountRequest).mockResolvedValue({});
 renderWithToast(<ActivityCertificationForm volunteerId={9} revision={2} content="결과" reward={{reward_policy:'TIME_V1',reward_point:100,activity_started_at:'2026-11-16T00:00:00Z',activity_ended_at:'2026-11-16T02:30:00Z',break_minutes:30}} onSaved={saved} onCancel={jest.fn()}/>);
 expect(screen.getByLabelText('시작')).toHaveValue('2026-11-16T09:00');
 expect(screen.getByText('실제 활동 120분 · 심사 후 최대 100P')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'수정본 제출'}));
 await waitFor(()=>expect(saved).toHaveBeenCalled());
 const data=jest.mocked(accountRequest).mock.calls[0][1]?.body as FormData;
 expect(data.get('activity_started_at')).toBe('2026-11-16T00:00:00.000Z');
 expect(data.get('activity_ended_at')).toBe('2026-11-16T02:30:00.000Z');
 expect(data.get('break_minutes')).toBe('30');expect(data.get('revision')).toBe('2');
});

it('이전 고정 포인트 활동은 추가 시간 입력을 요구하지 않는다',()=>{
 renderWithToast(<ActivityCertificationForm volunteerId={9} reward={{reward_policy:'LEGACY',reward_point:30}} onSaved={jest.fn()} onCancel={jest.fn()}/>);
 expect(screen.queryByLabelText('시작')).not.toBeInTheDocument();
});
