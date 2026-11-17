import { act, fireEvent, render, screen } from "@testing-library/react";
import { DragonContext } from "../components/DragonProvider";
import FloatingDragon from "../components/FloatingDragon";
import { dragonActivities } from "../components/DragonAvatar";

jest.mock("next/navigation", () => ({ usePathname: () => "/" }));

const state = { points:100, failed:false, visible:true, paused:false, motionClass:"", notice:null,
  retry:jest.fn(), show:jest.fn(), hide:jest.fn(), setPaused:jest.fn(), updateNotice:jest.fn(), acknowledgeNotice:jest.fn(), appearance:null, selectAppearance:jest.fn(), appearanceStatus:"ready" as const, appearanceError:"" };
function app(value:typeof state=state) { return <DragonContext.Provider value={value}><FloatingDragon /></DragonContext.Provider>; }
beforeEach(()=>{jest.useFakeTimers();localStorage.clear();});
afterEach(()=>{jest.useRealTimers();jest.restoreAllMocks();});

it.each([100,500,2000])("%sP 성장 단계는 같은 크기의 모션 이미지만 사용한다",points=>{
  render(app({...state,points}));const pet=screen.getByRole("region",{name:"화면 마스코트"});
  const seen=new Set<string>();
  for(const activity of dragonActivities) {
    expect(pet).toHaveAttribute("data-activity",activity.name);seen.add(activity.name);
    if(activity.name==='walk')expect(pet.querySelectorAll('img')).toHaveLength(2);
    for(const image of pet.querySelectorAll('img')) {
      const src=image.getAttribute('src')!;
      expect(new URL(src,'http://localhost').searchParams.get('url') ?? src).toMatch(/^\/mascot\/motions\/.+-framed\.webp$/);
      expect(image).toHaveAttribute('width','120');expect(image).toHaveAttribute('height','120');
    }
    act(()=>jest.advanceTimersByTime(activity.duration));
  }
  expect(seen.size).toBe(6);
});

it("알은 이동하지 않고 정지 설정은 성장한 펫의 동작 전환도 멈춘다",()=>{
  const view=render(app({...state,points:0})); const pet=screen.getByRole("region",{name:"화면 마스코트"});
  const x=pet.style.left;act(()=>jest.advanceTimersByTime(30000));expect(pet.style.left).toBe(x);expect(pet).toHaveAttribute('data-activity','egg');
  view.rerender(app({...state,paused:true,motionClass:'dragon-paused'}));
  act(()=>jest.advanceTimersByTime(30000));expect(pet).toHaveAttribute('data-activity','look');
});

it("짧게 걷고 사용자가 입력을 시작하면 즉시 멈춘다",()=>{
  render(app()); const pet=screen.getByRole('region',{name:'화면 마스코트'}); const before=parseFloat(pet.style.left);
  act(()=>jest.advanceTimersByTime(3200));act(()=>jest.advanceTimersByTime(800));expect(parseFloat(pet.style.left)).toBeLessThan(before);
  const stopped=pet.style.left;fireEvent.focusIn(document.body);act(()=>jest.advanceTimersByTime(1000));expect(pet.style.left).toBe(stopped);
});

it("키보드로 인사하고 새 공감 알림에는 기쁜 반응을 보인다",()=>{
  const view=render(app());fireEvent.keyDown(screen.getByRole('button',{name:'깨어나는 아기 용 이동'}),{key:'Enter'});
  expect(screen.getByRole('region',{name:'화면 마스코트'})).toHaveAttribute('data-activity','wave');
  view.rerender(<DragonContext.Provider value={{...state,notice:{id:8,kind:'like'}}}><FloatingDragon /></DragonContext.Provider>);
  expect(screen.getByRole('region',{name:'화면 마스코트'})).toHaveAttribute('data-activity','joy');
});
